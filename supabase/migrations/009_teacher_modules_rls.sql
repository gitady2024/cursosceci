-- ============================================================================
-- Migration 009: Allow professors to create and manage their own modules
-- ============================================================================

drop policy if exists "Profesores insert own modules" on public.modules;
create policy "Profesores insert own modules"
  on public.modules for insert
  to authenticated
  with check (
    public.current_user_role() = 'profesor'
    and created_by = auth.uid()
  );

drop policy if exists "Profesores update own modules" on public.modules;
create policy "Profesores update own modules"
  on public.modules for update
  to authenticated
  using (
    public.current_user_role() = 'profesor'
    and created_by = auth.uid()
  )
  with check (
    public.current_user_role() = 'profesor'
    and created_by = auth.uid()
  );

drop policy if exists "Profesores delete own modules" on public.modules;
create policy "Profesores delete own modules"
  on public.modules for delete
  to authenticated
  using (
    public.current_user_role() = 'profesor'
    and created_by = auth.uid()
  );
