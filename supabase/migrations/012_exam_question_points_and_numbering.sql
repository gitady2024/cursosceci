-- ============================================================================
-- Migration 012: Weighted points per exam question & clean duplicate numbering
-- ============================================================================

alter table public.exam_questions
  add column if not exists points integer not null default 1 check (points >= 1);

-- Clean duplicate leading "1. ", "2. ", etc. from question_text
update public.exam_questions
set question_text = regexp_replace(question_text, '^\s*\d+\.\s*', '')
where question_text ~ '^\s*\d+\.\s*';

-- Set weighted points for "Evaluación Unidades 1 a 5: Asincrónicas":
-- Questions 1-5 = 3 pts, 6-10 = 2 pts, 11-15 = 1 pt (Total = 30 pts)
update public.exam_questions eq
set points = case
  when eq.order_index between 1 and 5 then 3
  when eq.order_index between 6 and 10 then 2
  else 1
end
from public.exams e
where eq.exam_id = e.id
  and e.title = 'Evaluación Unidades 1 a 5: Asincrónicas';

-- Recreate get_exam_questions_for_student to include points
drop function if exists public.get_exam_questions_for_student(uuid);
create function public.get_exam_questions_for_student(p_exam_id uuid)
returns table (
  id uuid,
  order_index integer,
  question_text text,
  options jsonb,
  points integer
)
language sql
security definer
set search_path = public
as $$
  select eq.id, eq.order_index, eq.question_text, eq.options, eq.points
  from public.exam_questions eq
  join public.exams e on e.id = eq.exam_id
  where eq.exam_id = p_exam_id
    and (e.is_published = true or public.current_user_role() in ('coordinacion', 'profesor'))
  order by eq.order_index asc;
$$;

-- Update submit_exam_attempt to compute score using weighted points
create or replace function public.submit_exam_attempt(p_exam_id uuid, p_answers jsonb)
returns exam_attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_exam public.exams%rowtype;
  v_existing_count integer;
  v_next_attempt integer;
  v_total integer := 0;
  v_correct integer := 0;
  v_total_points integer := 0;
  v_earned_points integer := 0;
  v_score numeric(5,2);
  v_passed boolean;
  v_feedback jsonb := '[]'::jsonb;
  v_q record;
  v_selected integer;
  v_is_correct boolean;
  v_attempt public.exam_attempts%rowtype;
begin
  if v_user_id is null then
    raise exception 'No autenticado';
  end if;

  select * into v_exam from public.exams where id = p_exam_id;
  if not found then
    raise exception 'Examen no encontrado';
  end if;

  if not v_exam.is_published and public.current_user_role() = 'alumno' then
    raise exception 'Este examen aún no está publicado';
  end if;

  select count(*) into v_existing_count
  from public.exam_attempts
  where exam_id = p_exam_id and student_id = v_user_id;

  if v_existing_count >= v_exam.max_attempts then
    raise exception 'Ya utilizaste las % oportunidades permitidas para este examen', v_exam.max_attempts;
  end if;

  v_next_attempt := v_existing_count + 1;

  for v_q in
    select id, order_index, question_text, options, correct_option_index, explanation, coalesce(points, 1) as points
    from public.exam_questions
    where exam_id = p_exam_id
    order by order_index asc
  loop
    v_total := v_total + 1;
    v_total_points := v_total_points + v_q.points;
    v_selected := null;
    if p_answers ? (v_q.id::text) then
      v_selected := (p_answers->>(v_q.id::text))::integer;
    end if;

    v_is_correct := (v_selected is not null and v_selected = v_q.correct_option_index);
    if v_is_correct then
      v_correct := v_correct + 1;
      v_earned_points := v_earned_points + v_q.points;
    end if;

    v_feedback := v_feedback || jsonb_build_array(
      jsonb_build_object(
        'question_id', v_q.id,
        'question_text', v_q.question_text,
        'selected_index', v_selected,
        'correct_index', v_q.correct_option_index,
        'is_correct', v_is_correct,
        'explanation', v_q.explanation
      )
    );
  end loop;

  if v_total = 0 or v_total_points = 0 then
    raise exception 'El examen no tiene preguntas cargadas';
  end if;

  v_score := round((v_earned_points::numeric / v_total_points::numeric) * 100, 2);
  v_passed := v_score >= v_exam.passing_score;

  insert into public.exam_attempts (
    exam_id, student_id, attempt_number, answers,
    correct_count, total_questions, score_percent, passed, feedback
  )
  values (
    p_exam_id, v_user_id, v_next_attempt, p_answers,
    v_correct, v_total, v_score, v_passed, v_feedback
  )
  returning * into v_attempt;

  return v_attempt;
end;
$$;
