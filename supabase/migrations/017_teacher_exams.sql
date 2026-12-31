-- ============================================================================
-- Migration 017: Allow teachers to create, edit, and activate own exams
-- ============================================================================

drop policy if exists "Teachers create own exams" on public.exams;
create policy "Teachers create own exams"
  on public.exams for insert
  to authenticated
  with check (
    public.current_user_role() = 'profesor'
    and created_by = auth.uid()
  );

drop policy if exists "Teachers update own exams" on public.exams;
create policy "Teachers update own exams"
  on public.exams for update
  to authenticated
  using (
    public.current_user_role() = 'profesor'
    and created_by = auth.uid()
  )
  with check (
    public.current_user_role() = 'profesor'
    and created_by = auth.uid()
  );

drop policy if exists "Teachers delete own exams" on public.exams;
create policy "Teachers delete own exams"
  on public.exams for delete
  to authenticated
  using (
    public.current_user_role() = 'profesor'
    and created_by = auth.uid()
  );

drop policy if exists "Teachers manage own exam questions" on public.exam_questions;
create policy "Teachers manage own exam questions"
  on public.exam_questions for all
  to authenticated
  using (
    public.current_user_role() = 'profesor'
    and exists (
      select 1 from public.exams e
      where e.id = exam_questions.exam_id
        and e.created_by = auth.uid()
    )
  )
  with check (
    public.current_user_role() = 'profesor'
    and exists (
      select 1 from public.exams e
      where e.id = exam_questions.exam_id
        and e.created_by = auth.uid()
    )
  );
