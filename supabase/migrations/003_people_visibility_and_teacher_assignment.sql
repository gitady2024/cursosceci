-- ============================================================================
-- Migration 003: Assigned teacher for students & strict profiles RLS
-- ============================================================================

alter table public.profiles
  add column if not exists assigned_teacher_id uuid references public.profiles(id) on delete set null;

-- Restrict profiles visibility:
-- - Coordinacion can read/manage all profiles
-- - Users can read their own profile
-- - Staff (coordinacion/profesor) basic profile info remains readable for author joins in announcements/resources
-- - Students can NEVER read other students' profiles
drop policy if exists "Profiles readable by authenticated users" on public.profiles;
create policy "Profiles visibility by role"
  on public.profiles for select
  to authenticated
  using (
    public.current_user_role() = 'coordinacion'
    or id = auth.uid()
    or role in ('coordinacion', 'profesor')
  );
