-- ============================================================================
-- Migration 015: Add modality column to public.courses
-- ============================================================================

alter table public.courses
  add column if not exists modality text not null default 'Virtual';

update public.courses
set modality = 'Virtual (Sincrónico + Asincrónico)'
where code = 'EsencIA';
