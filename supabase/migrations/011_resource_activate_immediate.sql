-- ============================================================================
-- Migration 011: Activating a resource for students unlocks it immediately
-- ============================================================================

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
      unlock_at = case
        when p_visible = true and unlock_at > now() then null
        else unlock_at
      end,
      updated_at = now()
  where id = p_resource_id;

  return p_visible;
end;
$$;

-- Unlock resources already activated for students
update public.resources
set unlock_at = null,
    updated_at = now()
where is_visible_to_students = true
  and unlock_at > now();
