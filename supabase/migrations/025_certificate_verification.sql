-- ============================================================================
-- Migration 025: Certificate verification code & public verification RPC
-- ============================================================================

alter table public.certificate_issues
  add column if not exists verification_code text;

alter table public.certificate_issues
  alter column verification_code
  set default ('CECI-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)));

update public.certificate_issues
set verification_code = 'CECI-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
where verification_code is null;

alter table public.certificate_issues
  alter column verification_code set not null;

create unique index if not exists idx_certificate_issues_verification_code
  on public.certificate_issues(verification_code);

create or replace function public.verify_certificate(p_code text)
returns table (
  verification_code text,
  issued_at timestamptz,
  student_name text,
  student_dni_masked text,
  course_title text,
  cohort_name text,
  cohort_code text
)
language sql
security definer
set search_path = public
as $$
  select
    ci.verification_code,
    ci.issued_at,
    p.full_name as student_name,
    case
      when p.dni is null or length(trim(p.dni)) = 0 then null
      when length(trim(p.dni)) <= 3 then '***'
      else repeat('*', length(trim(p.dni)) - 3) || right(trim(p.dni), 3)
    end as student_dni_masked,
    cr.title as course_title,
    ch.name as cohort_name,
    ch.code as cohort_code
  from public.certificate_issues ci
  join public.profiles p on p.id = ci.student_id
  join public.cohorts ch on ch.id = ci.cohort_id
  join public.courses cr on cr.id = ch.course_id
  where upper(ci.verification_code) = upper(trim(p_code))
  limit 1;
$$;

grant execute on function public.verify_certificate(text) to anon, authenticated;
