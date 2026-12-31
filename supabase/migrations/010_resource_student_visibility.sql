-- ============================================================================
-- Migration 010: Teacher-activated student visibility on public.resources
-- ============================================================================

alter table public.resources
  add column if not exists is_visible_to_students boolean not null default false;

-- Update SELECT policy so students only see resources activated for students
drop policy if exists "Coordinacion and profesores read all resources" on public.resources;
create policy "Coordinacion and profesores read all resources"
  on public.resources for select
  to authenticated
  using (
    public.current_user_role() in ('coordinacion', 'profesor')
    or (
      is_visible_to_students = true
      and exists (
        select 1 from public.enrollments e
        where e.course_id = resources.course_id
          and e.user_id = auth.uid()
      )
      and (unlock_at is null or unlock_at <= now())
    )
  );

-- Safe RPC: Allows Coordinacion or Profesor to toggle ONLY is_visible_to_students
-- without granting UPDATE on Coordinacion-authored resource content to teachers.
create or replace function public.toggle_resource_student_visibility(
  p_resource_id uuid,
  p_visible boolean
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() not in ('coordinacion', 'profesor') then
    raise exception 'No autorizado';
  end if;

  update public.resources
  set is_visible_to_students = p_visible,
      updated_at = now()
  where id = p_resource_id;

  return p_visible;
end;
$$;
