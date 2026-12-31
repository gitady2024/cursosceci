-- ============================================================================
-- Migration 018: Teacher single-use invitation codes
-- ============================================================================

create table if not exists public.teacher_invites (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  course_id uuid references public.courses(id) on delete set null,
  cohort_id uuid references public.cohorts(id) on delete set null,
  label text,
  created_by uuid references public.profiles(id) on delete set null,
  used_by uuid references public.profiles(id) on delete set null,
  used_by_email text,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_teacher_invites_cohort
  on public.teacher_invites(cohort_id);

create index if not exists idx_teacher_invites_created_at
  on public.teacher_invites(created_at desc);

alter table public.teacher_invites enable row level security;

drop policy if exists "Coordinacion manage teacher invites" on public.teacher_invites;
create policy "Coordinacion manage teacher invites"
  on public.teacher_invites for all
  to authenticated
  using (public.current_user_role() = 'coordinacion')
  with check (public.current_user_role() = 'coordinacion');

-- Validate an unused, unrevoked teacher invite code without exposing the table to anon
create or replace function public.check_teacher_invite(p_code text)
returns table (
  id uuid,
  code text,
  course_id uuid,
  cohort_id uuid,
  course_title text,
  cohort_name text
)
language sql
security definer
set search_path = public
as $$
  select
    ti.id,
    ti.code,
    ti.course_id,
    ti.cohort_id,
    c.title as course_title,
    ch.name as cohort_name
  from public.teacher_invites ti
  left join public.courses c on c.id = ti.course_id
  left join public.cohorts ch on ch.id = ti.cohort_id
  where ti.code = upper(trim(p_code))
    and ti.used_at is null
    and ti.revoked_at is null
  limit 1;
$$;

-- Atomically mark an invite code as used
create or replace function public.claim_teacher_invite(
  p_code text,
  p_user_id uuid,
  p_email text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated_id uuid;
begin
  update public.teacher_invites
  set
    used_at = now(),
    used_by = p_user_id,
    used_by_email = nullif(trim(p_email), '')
  where code = upper(trim(p_code))
    and used_at is null
    and revoked_at is null
  returning id into v_updated_id;

  return v_updated_id is not null;
end;
$$;

grant execute on function public.check_teacher_invite(text) to anon, authenticated, service_role;
grant execute on function public.claim_teacher_invite(text, uuid, text) to anon, authenticated, service_role;
