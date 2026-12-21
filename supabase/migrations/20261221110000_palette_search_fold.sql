-- Palette/directory search parity fix (Breakpoint III).
--
-- Breakpoint II moved palette recall server-side but lost two
-- pre-existing behaviours, verified live against the seeded local
-- stack ("laxmi" returned [] while "lakshmi" returned 25):
--   1. transliteration folding (ADR-0005): laxmi/sreenivasan/
--      shrinivasan must match Lakshmi/Srinivasan;
--   2. honorific tokens (dr/mr/...) must never filter results
--      (both old client tokenizers dropped them; the directory
--      RPC also lost this, fixed by the guard clause below).
-- Folding now mirrors foldTransliteration() in
-- src/features/patients/api/patient-search-engine.ts step for
-- step. One-edit folded residues (muhammad/mohammed fold to
-- muhamad/muhamed) are NOT recalled: the old client index caught
-- them via length-scaled fuzzy, but a server-side pg_trgm tail
-- cost ~1s/query at 10k patients for a rare-spelling nicety.
-- Documented in docs/HARDENING_REVIEW.md.
-- Digit tokens are untouched: identifier matching stays
-- exact/prefix/suffix only, never fuzzy.

create or replace function public.patient_search_fold(p_text text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  with s0 as (select public.immutable_unaccent(lower(p_text)) as v),
       s1 as (select replace(v, 'ksh', 'x') as v from s0),
       s2 as (select replace(v, 'sh', 's') as v from s1),
       s3 as (select regexp_replace(v, '([tdkgb])h', '\1', 'g') as v from s2),
       s4 as (select replace(v, 'ee', 'i') as v from s3),
       s5 as (select replace(v, 'oo', 'u') as v from s4),
       s6 as (select replace(v, 'au', 'o') as v from s5),
       s7 as (select replace(v, 'o', 'u') as v from s6),
       s8 as (select replace(v, 'aa', 'a') as v from s7),
       s9 as (select replace(v, 'w', 'v') as v from s8)
  select regexp_replace(v, '([a-z])\1+', '\1', 'g') from s9;
$$;

revoke all on function public.patient_search_fold(text) from public;
grant execute on function public.patient_search_fold(text) to authenticated;

-- Expression index so folded-name substring recall stays fast as
-- the patient table grows (312 kB at 10k patients locally).
create index if not exists patients_fold_name_trgm_idx
  on public.patients using gin (public.patient_search_fold(coalesce(full_name, '')) extensions.gin_trgm_ops);

-- patient_directory: identical to 20261221090000 except the
-- honorific guard inside the token-AND NOT EXISTS (line noted).
CREATE OR REPLACE FUNCTION public.patient_directory(p_query text DEFAULT NULL::text, p_quick_filter text DEFAULT 'all'::text, p_sex text DEFAULT NULL::text, p_created_after timestamp with time zone DEFAULT NULL::timestamp with time zone, p_created_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_age_min integer DEFAULT NULL::integer, p_age_max integer DEFAULT NULL::integer, p_last_visit_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_last_visit_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_past_due_only boolean DEFAULT false, p_no_visits_only boolean DEFAULT false, p_sort text DEFAULT 'updated_at'::text, p_sort_dir text DEFAULT 'desc'::text, p_limit integer DEFAULT 25, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, op_number text, full_name text, date_of_birth date, legacy_age_years smallint, legacy_age_recorded_at timestamp with time zone, sex text, phone text, phone_secondary text, created_at timestamp with time zone, updated_at timestamp with time zone, last_visit_at timestamp with time zone, next_start_at timestamp with time zone, next_reason text, past_due_start_at timestamp with time zone, past_due_count bigint, has_active_treatment boolean, active_treatment_type text, total_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with base as (
    select p.*
    from public.patients p
    where p.archived_at is null
      -- token-AND search: every whitespace token matches name or a code.
      -- Decomposed NOT-ILIKE chain (no NOT(OR(...))): NULL-safe via
      -- coalesce, so a NULL column can never make the predicate
      -- unknown and silently keep the row.
      and (
        p_query is null or btrim(p_query) = ''
        or not exists (
          select 1
          from unnest(string_to_array(btrim(regexp_replace(p_query, '\s+', ' ', 'g')), ' ')) as tok(t)
          where tok.t <> ''
            -- Honorific tokens never filter (parity with the pre-RPC
            -- client tokenizers, which dropped SEARCH_HONORIFICS).
            and lower(tok.t) not in ('mr', 'mrs', 'ms', 'miss', 'dr', 'smt', 'thiru', 'master', 'mstr')
            and coalesce(p.full_name, '') not ilike '%' || replace(replace(replace(tok.t, '\', '\\'), '%', '\%'), '_', '\_') || '%'
            and coalesce(p.op_number, '') not ilike '%' || replace(replace(replace(tok.t, '\', '\\'), '%', '\%'), '_', '\_') || '%'
            and coalesce(p.phone, '') not ilike '%' || replace(replace(replace(tok.t, '\', '\\'), '%', '\%'), '_', '\_') || '%'
            and coalesce(p.phone_secondary, '') not ilike '%' || replace(replace(replace(tok.t, '\', '\\'), '%', '\%'), '_', '\_') || '%'
            and (
              tok.t !~ '^\d+$'
              or (
                regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') not like '%' || tok.t || '%'
                and regexp_replace(coalesce(p.phone_secondary, ''), '\D', '', 'g') not like '%' || tok.t || '%'
                and regexp_replace(coalesce(p.op_number, ''), '[\s\-/]', '', 'g') not ilike '%' || tok.t || '%'
              )
            )
        )
      )
      and (p_sex is null or p.sex = p_sex)
      and (p_created_after is null or p.created_at >= p_created_after)
      and (p_created_before is null or p.created_at <= p_created_before)
      and (
        p_quick_filter is null or p_quick_filter = 'all' or p_quick_filter = 'recent'
        or (
          p_quick_filter = 'upcoming'
          and exists (
            select 1 from public.appointments a
            where a.patient_id = p.id and a.status = 'scheduled' and a.start_at >= now()
          )
        )
        or (
          p_quick_filter = 'active'
          and exists (
            select 1 from public.treatments t
            where t.patient_id = p.id and t.status <> 'completed'
          )
        )
      )
      and (
        not p_past_due_only
        or exists (
          select 1 from public.appointments a
          where a.patient_id = p.id and a.status = 'scheduled' and a.start_at < now()
        )
      )
      and (
        not p_no_visits_only
        or not exists (select 1 from public.visits v where v.patient_id = p.id)
      )
      and (
        (p_last_visit_from is null and p_last_visit_to is null)
        or exists (
          select 1 from public.visits v
          where v.patient_id = p.id
            and (p_last_visit_from is null or v.visited_at >= p_last_visit_from)
            and (p_last_visit_to is null or v.visited_at <= p_last_visit_to)
        )
      )
  ),
  aged as (
    select b.*,
      case
        when b.date_of_birth is not null then
          (date_part('year', age((now() at time zone 'Asia/Kolkata')::date, b.date_of_birth)))::int
        else b.legacy_age_years
      end as age_years
    from base b
  ),
  filtered as (
    select *
    from aged
    where (p_age_min is null or (age_years is not null and age_years >= p_age_min))
      and (p_age_max is null or (age_years is not null and age_years <= p_age_max))
  ),
  ranked as (
    select e.*,
      case
        when p_query is null or btrim(p_query) = '' then 4
        when upper(regexp_replace(e.op_number, '[\s\-/]', '', 'g'))
             = upper(regexp_replace(btrim(p_query), '[\s\-/]', '', 'g')) then 0
        when regexp_replace(btrim(p_query), '\D', '', 'g') <> ''
             and (
               regexp_replace(coalesce(e.phone, ''), '\D', '', 'g')
                 = regexp_replace(btrim(p_query), '\D', '', 'g')
               or regexp_replace(coalesce(e.phone_secondary, ''), '\D', '', 'g')
                 = regexp_replace(btrim(p_query), '\D', '', 'g')
               or (
                 length(regexp_replace(btrim(p_query), '\D', '', 'g')) >= 10
                 and (
                   right(regexp_replace(coalesce(e.phone, ''), '\D', '', 'g'), 10)
                     = right(regexp_replace(btrim(p_query), '\D', '', 'g'), 10)
                   or right(regexp_replace(coalesce(e.phone_secondary, ''), '\D', '', 'g'), 10)
                     = right(regexp_replace(btrim(p_query), '\D', '', 'g'), 10)
                 )
               )
             ) then 1
        when lower(e.full_name) like lower(btrim(p_query)) || '%' then 2
        when lower(e.full_name) like '%' || lower(btrim(p_query)) || '%' then 3
        else 4
      end as rank_tier,
      case when p_sort = 'last_visit_at'
        then (select max(v.visited_at) from public.visits v where v.patient_id = e.id)
      end as sort_last_visit_at,
      case when p_sort = 'next_start_at'
        then (select min(a.start_at) from public.appointments a
              where a.patient_id = e.id and a.status = 'scheduled' and a.start_at >= now())
      end as sort_next_start_at
    from filtered e
  ),
  counted as (
    select count(*)::bigint as total_count from ranked
  ),
  windowed as (
    select r.id, row_number() over () as win_seq
    from ranked r
    order by
      case when p_query is not null and btrim(p_query) <> '' then r.rank_tier end,
      (case p_sort
         when 'full_name' then r.full_name
         when 'op_number' then r.op_number
       end) asc nulls last,
      (case when p_sort = 'full_name' and p_sort_dir = 'desc' then r.full_name end) desc nulls last,
      (case when p_sort = 'op_number' and p_sort_dir = 'desc' then r.op_number end) desc nulls last,
      (case when p_sort = 'created_at' and p_sort_dir = 'asc' then r.created_at end) asc nulls last,
      (case when p_sort = 'created_at' and p_sort_dir = 'desc' then r.created_at end) desc nulls last,
      (case when p_sort = 'updated_at' and p_sort_dir = 'asc' then r.updated_at end) asc nulls last,
      (case when p_sort = 'updated_at' and p_sort_dir = 'desc' then r.updated_at end) desc nulls last,
      (case when p_sort = 'last_visit_at' and p_sort_dir = 'asc' then r.sort_last_visit_at end) asc nulls last,
      (case when p_sort = 'last_visit_at' and p_sort_dir = 'desc' then r.sort_last_visit_at end) desc nulls last,
      (case when p_sort = 'next_start_at' and p_sort_dir = 'asc' then r.sort_next_start_at end) asc nulls last,
      (case when p_sort = 'next_start_at' and p_sort_dir = 'desc' then r.sort_next_start_at end) desc nulls last,
      r.updated_at desc,
      r.id
    limit greatest(coalesce(p_limit, 25), 0)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select
    f.id, f.op_number, f.full_name, f.date_of_birth, f.legacy_age_years,
    f.legacy_age_recorded_at, f.sex, f.phone, f.phone_secondary,
    f.created_at, f.updated_at,
    (select max(v.visited_at) from public.visits v where v.patient_id = f.id) as last_visit_at,
    nxt.start_at as next_start_at,
    nxt.reason as next_reason,
    pd.min_start as past_due_start_at,
    coalesce(pd.cnt, 0) as past_due_count,
    (tr.patient_id is not null) as has_active_treatment,
    tr.treatment_type as active_treatment_type,
    c.total_count
  from counted c
  left join windowed w on true
  left join filtered f on f.id = w.id
  left join lateral (
    select a.start_at, a.reason
    from public.appointments a
    where a.patient_id = f.id and a.status = 'scheduled' and a.start_at >= now()
    order by a.start_at, a.id limit 1
  ) nxt on true
  left join lateral (
    select min(a.start_at) as min_start, count(*) as cnt
    from public.appointments a
    where a.patient_id = f.id and a.status = 'scheduled' and a.start_at < now()
  ) pd on true
  left join lateral (
    select t.patient_id, min(t.treatment_type) as treatment_type
    from public.treatments t
    where t.patient_id = f.id and t.status <> 'completed'
    group by t.patient_id
  ) tr on true
  order by w.win_seq nulls last;
$function$;

revoke all on function public.patient_directory(text, text, text, timestamptz, timestamptz, integer, integer, timestamptz, timestamptz, boolean, boolean, text, text, integer, integer) from public;
grant execute on function public.patient_directory(text, text, text, timestamptz, timestamptz, integer, integer, timestamptz, timestamptz, boolean, boolean, text, text, integer, integer) to authenticated;

create or replace function public.patient_palette_search(p_query text)
returns table (
  id uuid,
  op_number text,
  full_name text,
  phone text,
  phone_secondary text,
  sex text,
  date_of_birth date,
  legacy_age_years smallint,
  legacy_age_recorded_at timestamptz,
  archived_at timestamptz,
  updated_at timestamptz,
  last_visit_at timestamptz,
  has_appointment_today boolean
)
language sql
stable
set search_path = ''
as $$
  with matched as (
    select p.id
    from (
      select p0.id, p0.full_name, p0.op_number, p0.phone, p0.phone_secondary, p0.updated_at,
             public.patient_search_fold(coalesce(p0.full_name, '')) as folded_name
      from public.patients p0
    ) p
    where p_query is null or btrim(p_query) = ''
       or not exists (
          select 1
          from unnest(string_to_array(btrim(regexp_replace(p_query, '\s+', ' ', 'g')), ' ')) as tok(t)
          cross join lateral (
            select public.patient_search_fold(tok.t) as ft,
                   '%' || replace(replace(replace(public.patient_search_fold(tok.t), '\', '\\'), '%', '\%'), '_', '\_') || '%' as ft_pat
          ) f
          where tok.t <> ''
            and lower(tok.t) not in ('mr', 'mrs', 'ms', 'miss', 'dr', 'smt', 'thiru', 'master', 'mstr')
            and coalesce(p.full_name, '') not ilike '%' || replace(replace(replace(tok.t, '\', '\\'), '%', '\%'), '_', '\_') || '%'
            and coalesce(p.op_number, '') not ilike '%' || replace(replace(replace(tok.t, '\', '\\'), '%', '\%'), '_', '\_') || '%'
            and coalesce(p.phone, '') not ilike '%' || replace(replace(replace(tok.t, '\', '\\'), '%', '\%'), '_', '\_') || '%'
            and coalesce(p.phone_secondary, '') not ilike '%' || replace(replace(replace(tok.t, '\', '\\'), '%', '\%'), '_', '\_') || '%'
            and p.folded_name not like f.ft_pat
            and (
              tok.t !~ '^\d+$'
              or (
                regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') not like '%' || tok.t || '%'
                and regexp_replace(coalesce(p.phone_secondary, ''), '\D', '', 'g') not like '%' || tok.t || '%'
              )
            )
        )
    order by p.updated_at desc, p.id
    limit 25
  )
  select
    p.id, p.op_number, p.full_name, p.phone, p.phone_secondary, p.sex,
    p.date_of_birth, p.legacy_age_years, p.legacy_age_recorded_at,
    p.archived_at, p.updated_at,
    (select max(v.visited_at) from public.visits v where v.patient_id = p.id),
    exists (
      select 1 from public.appointments a
      where a.patient_id = p.id and a.status = 'scheduled'
        and a.start_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
        and a.start_at < (date_trunc('day', now() at time zone 'Asia/Kolkata') + interval '1 day') at time zone 'Asia/Kolkata'
    )
  from public.patients p
  join matched m on m.id = p.id
  order by p.updated_at desc, p.id;
$$;

revoke all on function public.patient_palette_search(text) from public;
grant execute on function public.patient_palette_search(text) to authenticated;
