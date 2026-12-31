-- ============================================================================
-- Migration 005: Synchronous Class 1 & Class 2 attendance on enrollments
-- ============================================================================

alter table public.enrollments
  add column if not exists class_1_attended boolean not null default false,
  add column if not exists class_2_attended boolean not null default false;

drop policy if exists "Coordinacion can manage all enrollments" on public.enrollments;
create policy "Coordinacion can manage all enrollments"
  on public.enrollments for all
  to authenticated
  using (public.current_user_role() = 'coordinacion')
  with check (public.current_user_role() = 'coordinacion');

drop policy if exists "Teachers can read and update assigned students enrollments" on public.enrollments;
create policy "Teachers can read and update assigned students enrollments"
  on public.enrollments for update
  to authenticated
  using (
    public.current_user_role() = 'profesor'
    and exists (
      select 1 from public.profiles p
      where p.id = enrollments.user_id
        and p.assigned_teacher_id = auth.uid()
    )
  )
  with check (
    public.current_user_role() = 'profesor'
    and exists (
      select 1 from public.profiles p
      where p.id = enrollments.user_id
        and p.assigned_teacher_id = auth.uid()
    )
  );
