-- ============================================================================
-- Migration 006: Teacher-activated attendance forms for Class 1 & Class 2
-- ============================================================================

alter table public.cohorts
  add column if not exists class_1_attendance_open boolean not null default false,
  add column if not exists class_2_attendance_open boolean not null default false;

drop policy if exists "Teachers and coordinacion can toggle cohort attendance" on public.cohorts;
create policy "Teachers and coordinacion can toggle cohort attendance"
  on public.cohorts for update
  to authenticated
  using (public.current_user_role() in ('coordinacion', 'profesor'))
  with check (public.current_user_role() in ('coordinacion', 'profesor'));

create table if not exists public.attendance_submissions (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  class_number integer not null check (class_number in (1, 2)),
  student_name text not null,
  student_email text not null,
  student_dni text not null,
  class_date text not null,
  teacher_name text not null,
  class_duration text not null,
  favorite_topics text not null,
  modality text not null check (modality in ('Presencial', 'Online (por Internet)')),
  establishment text,
  submitted_at timestamptz not null default now(),
  unique(cohort_id, student_id, class_number)
);

alter table public.attendance_submissions enable row level security;

drop policy if exists "Coordinacion manages all attendance submissions" on public.attendance_submissions;
create policy "Coordinacion manages all attendance submissions"
  on public.attendance_submissions for all
  to authenticated
  using (public.current_user_role() = 'coordinacion')
  with check (public.current_user_role() = 'coordinacion');

drop policy if exists "Teachers read assigned students attendance submissions" on public.attendance_submissions;
create policy "Teachers read assigned students attendance submissions"
  on public.attendance_submissions for select
  to authenticated
  using (
    public.current_user_role() = 'profesor'
    and exists (
      select 1 from public.profiles p
      where p.id = attendance_submissions.student_id
        and p.assigned_teacher_id = auth.uid()
    )
  );

drop policy if exists "Students read own attendance submissions" on public.attendance_submissions;
create policy "Students read own attendance submissions"
  on public.attendance_submissions for select
  to authenticated
  using (student_id = auth.uid());

drop policy if exists "Students insert own attendance submissions when open" on public.attendance_submissions;
create policy "Students insert own attendance submissions when open"
  on public.attendance_submissions for insert
  to authenticated
  with check (
    student_id = auth.uid()
    and exists (
      select 1 from public.cohorts ch
      where ch.id = attendance_submissions.cohort_id
        and (
          (attendance_submissions.class_number = 1 and ch.class_1_attendance_open = true)
          or (attendance_submissions.class_number = 2 and ch.class_2_attendance_open = true)
        )
    )
  );

create or replace function public.sync_attendance_to_enrollment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.class_number = 1 then
    update public.enrollments
    set class_1_attended = true
    where cohort_id = new.cohort_id
      and user_id = new.student_id;
  elsif new.class_number = 2 then
    update public.enrollments
    set class_2_attended = true
    where cohort_id = new.cohort_id
      and user_id = new.student_id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_attendance_submission_created on public.attendance_submissions;
create trigger on_attendance_submission_created
  after insert on public.attendance_submissions
  for each row execute procedure public.sync_attendance_to_enrollment();
