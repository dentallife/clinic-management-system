-- Directory generic-plan fix (Breakpoint III).
--
-- patient_directory as a LANGUAGE SQL function planned with
-- unknown parameters: at 25k patients the default page took
-- ~1.1s via REST (264ms with literal constants) and the
-- past-due filter took 7.4s / timed out (per-row correlated
-- EXISTS probes instead of a hashed subplan). Two fixes:
--   1. correlated EXISTS quick-filters become uncorrelated
--      IN/NOT IN semi-joins (hashed once per call even under a
--      generic plan): past-due 7.4s -> ~35ms at 25k locally.
--   2. the function becomes plpgsql EXECUTE format(...) with
--      every parameter inlined via %L, restoring literal-plan
--      quality (default page ~1.1s -> ~280ms at 25k locally).
-- %L quoting makes inlining injection-safe (typed params only;
-- no raw concatenation). Also casts legacy_age_recorded_at
-- (date column) to timestamptz explicitly to match the
-- RETURNS TABLE contract the SQL version coerced silently.
-- Query body otherwise identical to 20261221090000 (plus the
-- honorific guard from 20261221110000).

create or replace function public.patient_directory(p_query text default null, p_quick_filter text default 'all', p_sex text default null, p_created_after timestamptz default null, p_created_before timestamptz default null, p_age_min integer default null, p_age_max integer default null, p_last_visit_from timestamptz default null, p_last_visit_to timestamptz default null, p_past_due_only boolean default false, p_no_visits_only boolean default false, p_sort text default 'updated_at', p_sort_dir text default 'desc', p_limit integer default 25, p_offset integer default 0)
returns table (id uuid, op_number text, full_name text, date_of_birth date, legacy_age_years smallint, legacy_age_recorded_at timestamptz, sex text, phone text, phone_secondary text, created_at timestamptz, updated_at timestamptz, last_visit_at timestamptz, next_start_at timestamptz, next_reason text, past_due_start_at timestamptz, past_due_count bigint, has_active_treatment boolean, active_treatment_type text, total_count bigint)
language plpgsql
stable
set search_path = ''
as $bp3fn$
begin
  return query execute format($bp3fmt$
  with base as (
    select p.*
    from public.patients p
    where p.archived_at is null
      -- token-AND search: every whitespace token matches name or a code.
      -- Decomposed NOT-ILIKE chain (no NOT(OR(...))): NULL-safe via
      -- coalesce, so a NULL column can never make the predicate
      -- unknown and silently keep the row.
      and (
        %L is null or btrim(%L) = ''
        or not exists (
          select 1
          from unnest(string_to_array(btrim(regexp_replace(%L, '\s+', ' ', 'g')), ' ')) as tok(t)
          where tok.t <> ''
            -- Honorific tokens never filter (parity with the pre-RPC
            -- client tokenizers, which dropped SEARCH_HONORIFICS).
            and lower(tok.t) not in ('mr', 'mrs', 'ms', 'miss', 'dr', 'smt', 'thiru', 'master', 'mstr')
            and coalesce(p.full_name, '') not ilike '%%' || replace(replace(replace(tok.t, '\', '\\'), '%%', '\%%'), '_', '\_') || '%%'
            and coalesce(p.op_number, '') not ilike '%%' || replace(replace(replace(tok.t, '\', '\\'), '%%', '\%%'), '_', '\_') || '%%'
            and coalesce(p.phone, '') not ilike '%%' || replace(replace(replace(tok.t, '\', '\\'), '%%', '\%%'), '_', '\_') || '%%'
            and coalesce(p.phone_secondary, '') not ilike '%%' || replace(replace(replace(tok.t, '\', '\\'), '%%', '\%%'), '_', '\_') || '%%'
            and (
              tok.t !~ '^\d+$'
              or (
                regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') not like '%%' || tok.t || '%%'
                and regexp_replace(coalesce(p.phone_secondary, ''), '\D', '', 'g') not like '%%' || tok.t || '%%'
                and regexp_replace(coalesce(p.op_number, ''), '[\s\-/]', '', 'g') not ilike '%%' || tok.t || '%%'
              )
            )
        )
      )
      and (%L is null or p.sex = %L)
      and (%L is null or p.created_at >= %L)
      and (%L is null or p.created_at <= %L)
      and (
        %L is null or %L = 'all' or %L = 'recent'
        or (
          %L = 'upcoming'
          and p.id in (
            select a2.patient_id from public.appointments a2
            where a2.status = 'scheduled' and a2.start_at >= now()
          )
        )
        or (
          %L = 'active'
          and p.id in (
            select t2.patient_id from public.treatments t2
            where t2.status <> 'completed'
          )
        )
      )
      and (
        not %L
        or p.id in (
          select a3.patient_id from public.appointments a3
          where a3.status = 'scheduled' and a3.start_at < now()
        )
      )
      and (
        not %L
        or p.id not in (select v3.patient_id from public.visits v3)
      )
      and (
        (%L is null and %L is null)
        or p.id in (
          select v4.patient_id from public.visits v4
          where (%L is null or v4.visited_at >= %L)
            and (%L is null or v4.visited_at <= %L)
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
    where (%L is null or (age_years is not null and age_years >= %L))
      and (%L is null or (age_years is not null and age_years <= %L))
  ),
  ranked as (
    select e.*,
      case
        when %L is null or btrim(%L) = '' then 4
        when upper(regexp_replace(e.op_number, '[\s\-/]', '', 'g'))
             = upper(regexp_replace(btrim(%L), '[\s\-/]', '', 'g')) then 0
        when regexp_replace(btrim(%L), '\D', '', 'g') <> ''
             and (
               regexp_replace(coalesce(e.phone, ''), '\D', '', 'g')
                 = regexp_replace(btrim(%L), '\D', '', 'g')
               or regexp_replace(coalesce(e.phone_secondary, ''), '\D', '', 'g')
                 = regexp_replace(btrim(%L), '\D', '', 'g')
               or (
                 length(regexp_replace(btrim(%L), '\D', '', 'g')) >= 10
                 and (
                   right(regexp_replace(coalesce(e.phone, ''), '\D', '', 'g'), 10)
                     = right(regexp_replace(btrim(%L), '\D', '', 'g'), 10)
                   or right(regexp_replace(coalesce(e.phone_secondary, ''), '\D', '', 'g'), 10)
                     = right(regexp_replace(btrim(%L), '\D', '', 'g'), 10)
                 )
               )
             ) then 1
        when lower(e.full_name) like lower(btrim(%L)) || '%%' then 2
        when lower(e.full_name) like '%%' || lower(btrim(%L)) || '%%' then 3
        else 4
      end as rank_tier,
      case when %L = 'last_visit_at'
        then (select max(v.visited_at) from public.visits v where v.patient_id = e.id)
      end as sort_last_visit_at,
      case when %L = 'next_start_at'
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
      case when %L is not null and btrim(%L) <> '' then r.rank_tier end,
      (case %L
         when 'full_name' then r.full_name
         when 'op_number' then r.op_number
       end) asc nulls last,
      (case when %L = 'full_name' and %L = 'desc' then r.full_name end) desc nulls last,
      (case when %L = 'op_number' and %L = 'desc' then r.op_number end) desc nulls last,
      (case when %L = 'created_at' and %L = 'asc' then r.created_at end) asc nulls last,
      (case when %L = 'created_at' and %L = 'desc' then r.created_at end) desc nulls last,
      (case when %L = 'updated_at' and %L = 'asc' then r.updated_at end) asc nulls last,
      (case when %L = 'updated_at' and %L = 'desc' then r.updated_at end) desc nulls last,
      (case when %L = 'last_visit_at' and %L = 'asc' then r.sort_last_visit_at end) asc nulls last,
      (case when %L = 'last_visit_at' and %L = 'desc' then r.sort_last_visit_at end) desc nulls last,
      (case when %L = 'next_start_at' and %L = 'asc' then r.sort_next_start_at end) asc nulls last,
      (case when %L = 'next_start_at' and %L = 'desc' then r.sort_next_start_at end) desc nulls last,
      r.updated_at desc,
      r.id
    limit greatest(coalesce(%L, 25), 0)
    offset greatest(coalesce(%L, 0), 0)
  )
  select
    f.id, f.op_number, f.full_name, f.date_of_birth, f.legacy_age_years,
    f.legacy_age_recorded_at::timestamptz, f.sex, f.phone, f.phone_secondary,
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
$bp3fmt$, p_query, p_query, p_query, p_sex, p_sex, p_created_after, p_created_after, p_created_before, p_created_before, p_quick_filter, p_quick_filter, p_quick_filter, p_quick_filter, p_quick_filter, p_past_due_only, p_no_visits_only, p_last_visit_from, p_last_visit_to, p_last_visit_from, p_last_visit_from, p_last_visit_to, p_last_visit_to, p_age_min, p_age_min, p_age_max, p_age_max, p_query, p_query, p_query, p_query, p_query, p_query, p_query, p_query, p_query, p_query, p_query, p_sort, p_sort, p_query, p_query, p_sort, p_sort, p_sort_dir, p_sort, p_sort_dir, p_sort, p_sort_dir, p_sort, p_sort_dir, p_sort, p_sort_dir, p_sort, p_sort_dir, p_sort, p_sort_dir, p_sort, p_sort_dir, p_sort, p_sort_dir, p_sort, p_sort_dir, p_limit, p_offset);
end;
$bp3fn$;
revoke all on function public.patient_directory(text, text, text, timestamptz, timestamptz, integer, integer, timestamptz, timestamptz, boolean, boolean, text, text, integer, integer) from public;
grant execute on function public.patient_directory(text, text, text, timestamptz, timestamptz, integer, integer, timestamptz, timestamptz, boolean, boolean, text, text, integer, integer) to authenticated;
