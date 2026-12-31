-- ============================================================================
-- Migration 007: Teacher class days & schedule slots on public.profiles
-- ============================================================================

alter table public.profiles
  add column if not exists teaching_schedule jsonb;
