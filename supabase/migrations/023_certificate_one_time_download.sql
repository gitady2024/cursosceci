-- ============================================================================
-- Migration 023: Track one-time student certificate download
-- ============================================================================

alter table public.certificate_issues
  add column if not exists student_downloaded_at timestamptz;
