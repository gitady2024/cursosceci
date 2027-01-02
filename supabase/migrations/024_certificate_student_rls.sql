-- ============================================================================
-- Migration 024: Allow enrolled students to read certificate templates
-- and claim their one-time certificate download even without service role key
-- ============================================================================

drop policy if exists "Students read cohort certificate template" on public.certificate_templates;
create policy "Students read cohort certificate template"
  on public.certificate_templates for select
  using (
    exists (
      select 1 from public.enrollments e
      where e.cohort_id = certificate_templates.cohort_id
        and e.user_id = auth.uid()
    )
  );

drop policy if exists "Students claim own certificate download" on public.certificate_issues;
create policy "Students claim own certificate download"
  on public.certificate_issues for update
  using (
    student_id = auth.uid()
    and student_downloaded_at is null
  )
  with check (
    student_id = auth.uid()
    and student_downloaded_at is not null
  );

drop policy if exists "Students insert own certificate download" on public.certificate_issues;
create policy "Students insert own certificate download"
  on public.certificate_issues for insert
  with check (
    student_id = auth.uid()
    and email_sent = false
    and drive_file_id is null
    and drive_file_url is null
    and issued_by is null
    and student_downloaded_at is not null
    and exists (
      select 1 from public.enrollments e
      where e.cohort_id = certificate_issues.cohort_id
        and e.user_id = auth.uid()
    )
  );
