-- Patient directory aggregates as one exact SQL function.
--
-- Replaces loadPatientDirectoryStats' client-side distinct counting
-- over .limit(2000) id fetches, which silently undercounts once more
-- than 2,000 future-scheduled appointments (or active treatments)
-- exist. Semantics mirror the previous client computation exactly:
-- archived patients excluded from the patient counts; upcoming /
-- active-treatment distinct counts span all appointments/treatments
-- regardless of patient archival. SECURITY INVOKER (default) so RLS
-- applies as the calling staff member.

create or replace function public.patient_directory_stats(p_month_start timestamptz)
returns table (
  total bigint,
  new_this_month bigint,
  upcoming_patients bigint,
  active_treatment_patients bigint
)
language sql
stable
set search_path to ''
as $$
  select
    (select count(*) from public.patients p where p.archived_at is null),
    (select count(*) from public.patients p
      where p.archived_at is null and p.created_at >= p_month_start),
    (select count(distinct a.patient_id)
      from public.appointments a
      where a.status = 'scheduled' and a.start_at >= now()),
    (select count(distinct t.patient_id)
      from public.treatments t
      where t.status <> 'completed');
$$;

revoke all on function public.patient_directory_stats(timestamptz) from public;
grant execute on function public.patient_directory_stats(timestamptz) to authenticated;
