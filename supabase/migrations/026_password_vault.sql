-- ============================================================================
-- Migration 026: Encrypted password vault for Coordinacion verification
-- ============================================================================

create table if not exists public.user_password_vault (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  encrypted_password text not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.user_password_vault enable row level security;

drop policy if exists "Coordinacion manage password vault" on public.user_password_vault;
create policy "Coordinacion manage password vault"
  on public.user_password_vault for all
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'coordinacion'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'coordinacion'
    )
  );

drop policy if exists "Users insert own password vault" on public.user_password_vault;
create policy "Users insert own password vault"
  on public.user_password_vault for insert
  with check (user_id = auth.uid());

drop policy if exists "Users update own password vault" on public.user_password_vault;
create policy "Users update own password vault"
  on public.user_password_vault for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
