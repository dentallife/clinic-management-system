-- Scalable server-side directory + palette search (Breakpoint II).
--
-- Replaces:
--  * capped client-side id-list quick filters (2,000-row fetches,
--    silently incomplete beyond that) — now EXISTS subqueries;
--  * the 200-row client window for age/extras-sort/ranked search —
--    now computed in SQL over the full matched set;
--  * loadPalettePatientIndex's 5,000-most-recent client index —
--    palette patients now come from patient_palette_search.
--
-- SECURITY INVOKER (default): RLS applies as the calling staff
-- member, exactly as the previous PostgREST queries behaved.
-- Search matching mirrors buildPatientSearchPatterns (token-AND,
-- per-token name-OR-codes) with ILIKE escaping done in SQL.
-- No silent truncation anywhere: counts are exact, windows are
-- explicit LIMIT/OFFSET over deterministic (…, id) ordering.

create or replace function public.patient_directory(
  p_query text default null,
  p_quick_filter text default 'all',
  p_sex text default null,
  p_created_after timestamptz default null,
  p_created_before timestamptz default null,
  p_age_min integer default null,
  p_age_max integer default null,
  p_last_visit_from timestamptz default null,
  p_last_visit_to timestamptz default null,
  p_past_due_only boolean default false,
  p_no_visits_only boolean default false,
  p_sort text default 'updated_at',
  p_sort_dir text default 'desc',
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid,
  op_number text,
  full_name text,
  date_of_birth date,
  legacy_age_years smallint,
  legacy_age_recorded_at timestamptz,
  sex text,
  phone text,
  phone_secondary text,
  created_at timestamptz,
  updated_at timestamptz,
  last_visit_at timestamptz,
  next_start_at timestamptz,
  next_reason text,
  past_due_start_at timestamptz,
  past_due_count bigint,
  has_active_treatment boolean,
  active_treatment_type text,
  total_count bigint
)
language sql
stable
set search_path to ''
as $$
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
$$;

revoke all on function public.patient_directory(text, text, text, timestamptz, timestamptz, integer, integer, timestamptz, timestamptz, boolean, boolean, text, text, integer, integer) from public;
grant execute on function public.patient_directory(text, text, text, timestamptz, timestamptz, integer, integer, timestamptz, timestamptz, boolean, boolean, text, text, integer, integer) to authenticated;

-- Palette search: bounded server-side patient matches (minimal
-- columns), most-recently-updated archived-inclusive order kept
-- from the previous index semantics, exact identifier first.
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
set search_path to ''
as $$
  with matched as (
    select p.id
    from public.patients p
    where p_query is null or btrim(p_query) = ''
       or not exists (
          select 1
          from unnest(string_to_array(btrim(regexp_replace(p_query, '\s+', ' ', 'g')), ' ')) as tok(t)
          where tok.t <> ''
            and coalesce(p.full_name, '') not ilike '%' || replace(replace(replace(tok.t, '\', '\\'), '%', '\%'), '_', '\_') || '%'
            and coalesce(p.op_number, '') not ilike '%' || replace(replace(replace(tok.t, '\', '\\'), '%', '\%'), '_', '\_') || '%'
            and coalesce(p.phone, '') not ilike '%' || replace(replace(replace(tok.t, '\', '\\'), '%', '\%'), '_', '\_') || '%'
            and coalesce(p.phone_secondary, '') not ilike '%' || replace(replace(replace(tok.t, '\', '\\'), '%', '\%'), '_', '\_') || '%'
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
