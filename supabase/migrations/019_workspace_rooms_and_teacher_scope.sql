-- ============================================================================
-- Migration 019: Workspace rooms pool & teacher-scoped classes/resources
-- ============================================================================

-- 1. Workspace rooms pool (1..6+ reusable Google Workspace accounts)
create table if not exists public.workspace_rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  workspace_email text not null unique,
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);

alter table public.workspace_rooms enable row level security;

drop policy if exists "Coordinacion manages workspace_rooms" on public.workspace_rooms;
create policy "Coordinacion manages workspace_rooms"
  on public.workspace_rooms for all
  to authenticated
  using (public.current_user_role() = 'coordinacion')
  with check (public.current_user_role() = 'coordinacion');

drop policy if exists "Staff reads workspace_rooms" on public.workspace_rooms;
create policy "Staff reads workspace_rooms"
  on public.workspace_rooms for select
  to authenticated
  using (public.current_user_role() in ('coordinacion', 'profesor'));

-- 2. Extend modules with teacher scope, workspace room & recording/reminder tracking
alter table public.modules
  add column if not exists teacher_id uuid references public.profiles(id) on delete set null,
  add column if not exists workspace_room_id uuid references public.workspace_rooms(id) on delete set null,
  add column if not exists class_number smallint check (class_number in (1, 2)),
  add column if not exists duration_minutes integer not null default 120,
  add column if not exists google_event_id text,
  add column if not exists recording_status text not null default 'pending'
    check (recording_status in ('pending', 'published', 'not_found')),
  add column if not exists reminder_48h_sent_at timestamptz;

-- Prevent double-booking the same Workspace room at the exact same date/time
create unique index if not exists idx_modules_unique_room_datetime
  on public.modules (workspace_room_id, class_date)
  where workspace_room_id is not null and class_date is not null;

-- 3. Extend resources with optional teacher_id scope
alter table public.resources
  add column if not exists teacher_id uuid references public.profiles(id) on delete set null;

-- 4. Update modules SELECT RLS so students only see general modules or their assigned teacher's modules
drop policy if exists "Modules readable by authenticated" on public.modules;
create policy "Modules readable by role and assigned teacher"
  on public.modules for select
  to authenticated
  using (
    public.current_user_role() = 'coordinacion'
    or (
      public.current_user_role() = 'profesor'
      and (
        teacher_id is null
        or teacher_id = auth.uid()
        or created_by = auth.uid()
      )
    )
    or (
      is_published = true
      and (
        teacher_id is null
        or exists (
          select 1
          from public.enrollments e
          join public.profiles p on p.id = auth.uid()
          where e.user_id = auth.uid()
            and e.course_id = modules.course_id
            and (modules.cohort_id is null or e.cohort_id = modules.cohort_id)
            and coalesce(e.assigned_teacher_id, p.assigned_teacher_id) = modules.teacher_id
        )
      )
    )
  );

-- 5. Update resources SELECT RLS so teacher-scoped resources only show to that teacher's students
drop policy if exists "Coordinacion and profesores read all resources" on public.resources;
create policy "Resources visibility by role and assigned teacher"
  on public.resources for select
  to authenticated
  using (
    public.current_user_role() in ('coordinacion', 'profesor')
    or (
      exists (
        select 1
        from public.enrollments e
        join public.profiles p on p.id = auth.uid()
        where e.course_id = resources.course_id
          and (resources.cohort_id is null or e.cohort_id = resources.cohort_id)
          and e.user_id = auth.uid()
          and (
            resources.teacher_id is null
            or coalesce(e.assigned_teacher_id, p.assigned_teacher_id) = resources.teacher_id
          )
      )
      and is_visible_to_students = true
      and (unlock_at is null or unlock_at <= now())
    )
  );

-- 6. Targeted notification RPC for a specific teacher's assigned students
create or replace function public.notify_teacher_students(
  p_course_id uuid,
  p_cohort_id uuid,
  p_teacher_id uuid,
  p_type text,
  p_title text,
  p_message text,
  p_link_url text default '/campus/clases'
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if public.current_user_role() not in ('coordinacion', 'profesor') then
    raise exception 'No autorizado';
  end if;

  insert into public.notifications (user_id, course_id, cohort_id, type, title, message, link_url)
  select e.user_id, p_course_id, coalesce(p_cohort_id, e.cohort_id), p_type, p_title, p_message, p_link_url
  from public.enrollments e
  join public.profiles p on p.id = e.user_id
  where e.course_id = p_course_id
    and e.role = 'alumno'
    and (p_cohort_id is null or e.cohort_id = p_cohort_id)
    and (
      p_teacher_id is null
      or coalesce(e.assigned_teacher_id, p.assigned_teacher_id) = p_teacher_id
    );

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
