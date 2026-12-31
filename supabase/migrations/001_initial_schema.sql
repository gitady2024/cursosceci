-- ============================================================================
-- Campus: Cursos Inteligencia Artificial
-- Curso inicial: Alfabetización en Inteligencia Artificial (EsencIA)
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. PROFILES (extends auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  role text not null check (role in ('coordinacion', 'profesor', 'alumno')) default 'alumno',
  avatar_url text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Helper function to check role without infinite RLS recursion
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

-- 2. COURSES
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  code text not null,
  edition text not null default '2026',
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.courses enable row level security;

-- 3. ENROLLMENTS (students & teachers)
create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('profesor', 'alumno')) default 'alumno',
  enrolled_at timestamptz not null default now(),
  unique(course_id, user_id)
);

alter table public.enrollments enable row level security;

-- 4. MODULES / CLASSES
create table if not exists public.modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  description text,
  order_index integer not null default 0,
  class_date timestamptz,
  meeting_url text,
  is_published boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.modules enable row level security;

-- 5. RESOURCES REPOSITORY
create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  module_id uuid references public.modules(id) on delete set null,
  title text not null,
  description text,
  resource_type text not null check (resource_type in ('file', 'link', 'text')),
  file_path text,
  file_name text,
  external_url text,
  content_text text,
  author_id uuid not null references public.profiles(id) on delete cascade,
  author_role text not null check (author_role in ('coordinacion', 'profesor')),
  unlock_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.resources enable row level security;

-- 6. ANNOUNCEMENTS (Stream / Tablón)
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  category text not null check (category in ('general', 'clase', 'recurso', 'examen', 'encuesta')) default 'general',
  is_pinned boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.announcements enable row level security;

-- 7. NOTIFICATIONS (Avisos a alumnos)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid references public.courses(id) on delete cascade,
  type text not null check (type in ('enrollment', 'class_date', 'resource', 'exam', 'survey', 'general')),
  title text not null,
  message text not null,
  link_url text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.notifications enable row level security;

-- 8. EXAMS (Autoevaluación: 15 preguntas, 60% aprobación, hasta 3 intentos)
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  module_id uuid references public.modules(id) on delete set null,
  title text not null,
  description text,
  passing_score integer not null default 60 check (passing_score between 1 and 100),
  max_attempts integer not null default 3 check (max_attempts between 1 and 10),
  question_count integer not null default 15 check (question_count >= 1),
  time_limit_minutes integer,
  is_published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.exams enable row level security;

-- 9. EXAM QUESTIONS
create table if not exists public.exam_questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  order_index integer not null default 0,
  question_text text not null,
  options jsonb not null,
  correct_option_index integer not null,
  explanation text
);

alter table public.exam_questions enable row level security;

-- 10. EXAM ATTEMPTS
create table if not exists public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  attempt_number integer not null check (attempt_number >= 1 and attempt_number <= 3),
  answers jsonb not null,
  correct_count integer not null,
  total_questions integer not null,
  score_percent numeric(5,2) not null,
  passed boolean not null,
  feedback jsonb not null,
  submitted_at timestamptz not null default now(),
  unique(exam_id, student_id, attempt_number)
);

alter table public.exam_attempts enable row level security;

-- 11. SURVEYS
create table if not exists public.surveys (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  description text,
  target_role text not null check (target_role in ('all', 'alumno', 'profesor')) default 'all',
  is_anonymous boolean not null default true,
  is_published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.surveys enable row level security;

-- 12. SURVEY QUESTIONS
create table if not exists public.survey_questions (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys(id) on delete cascade,
  order_index integer not null default 0,
  question_text text not null,
  question_type text not null check (question_type in ('rating', 'choice', 'text')),
  options jsonb
);

alter table public.survey_questions enable row level security;

-- 13. SURVEY SUBMISSIONS (tracks who completed a survey without exposing anonymous answers)
create table if not exists public.survey_submissions (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  submitted_at timestamptz not null default now(),
  unique(survey_id, user_id)
);

alter table public.survey_submissions enable row level security;

-- 14. SURVEY RESPONSES (answers; respondent_id is null when survey is anonymous)
create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys(id) on delete cascade,
  respondent_id uuid references public.profiles(id) on delete set null,
  answers jsonb not null,
  submitted_at timestamptz not null default now()
);

alter table public.survey_responses enable row level security;

-- ============================================================================
-- RLS POLICIES
-- ============================================================================

-- PROFILES
create policy "Profiles readable by authenticated users"
  on public.profiles for select to authenticated using (true);

create policy "Users can update own profile"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "Coordinacion can manage all profiles"
  on public.profiles for all to authenticated
  using (public.current_user_role() = 'coordinacion');

-- COURSES
create policy "Courses readable by everyone"
  on public.courses for select using (true);

create policy "Coordinacion manages courses"
  on public.courses for all to authenticated
  using (public.current_user_role() = 'coordinacion');

-- ENROLLMENTS
create policy "Enrollments readable by authenticated"
  on public.enrollments for select to authenticated using (true);

create policy "Students can self-enroll as alumno"
  on public.enrollments for insert to authenticated
  with check (user_id = auth.uid() and role = 'alumno');

create policy "Coordinacion manages enrollments"
  on public.enrollments for all to authenticated
  using (public.current_user_role() = 'coordinacion');

-- MODULES
create policy "Modules readable by authenticated"
  on public.modules for select to authenticated
  using (
    is_published = true
    or public.current_user_role() in ('coordinacion', 'profesor')
  );

create policy "Coordinacion manages modules"
  on public.modules for all to authenticated
  using (public.current_user_role() = 'coordinacion');

-- RESOURCES
create policy "Coordinacion and profesores read all resources"
  on public.resources for select to authenticated
  using (
    public.current_user_role() in ('coordinacion', 'profesor')
    or (
      exists (
        select 1 from public.enrollments e
        where e.course_id = resources.course_id and e.user_id = auth.uid()
      )
      and (unlock_at is null or unlock_at <= now())
    )
  );

create policy "Coordinacion manages all resources"
  on public.resources for all to authenticated
  using (public.current_user_role() = 'coordinacion');

create policy "Profesores insert own resources"
  on public.resources for insert to authenticated
  with check (
    public.current_user_role() = 'profesor'
    and author_id = auth.uid()
    and author_role = 'profesor'
  );

create policy "Profesores update own resources"
  on public.resources for update to authenticated
  using (public.current_user_role() = 'profesor' and author_id = auth.uid())
  with check (public.current_user_role() = 'profesor' and author_id = auth.uid());

create policy "Profesores delete own resources"
  on public.resources for delete to authenticated
  using (public.current_user_role() = 'profesor' and author_id = auth.uid());

-- ANNOUNCEMENTS
create policy "Announcements readable by authenticated"
  on public.announcements for select to authenticated using (true);

create policy "Coordinacion and profesores post announcements"
  on public.announcements for insert to authenticated
  with check (
    public.current_user_role() in ('coordinacion', 'profesor')
    and author_id = auth.uid()
  );

create policy "Coordinacion manages announcements; profesores edit own"
  on public.announcements for update to authenticated
  using (
    public.current_user_role() = 'coordinacion'
    or (public.current_user_role() = 'profesor' and author_id = auth.uid())
  );

create policy "Coordinacion deletes announcements; profesores delete own"
  on public.announcements for delete to authenticated
  using (
    public.current_user_role() = 'coordinacion'
    or (public.current_user_role() = 'profesor' and author_id = auth.uid())
  );

-- NOTIFICATIONS
create policy "Users read own notifications"
  on public.notifications for select to authenticated
  using (user_id = auth.uid());

create policy "Users mark own notifications read"
  on public.notifications for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "Coordinacion and profesores insert notifications"
  on public.notifications for insert to authenticated
  with check (
    public.current_user_role() in ('coordinacion', 'profesor')
    or user_id = auth.uid()
  );

-- EXAMS
create policy "Published exams readable by authenticated"
  on public.exams for select to authenticated
  using (
    is_published = true
    or public.current_user_role() in ('coordinacion', 'profesor')
  );

create policy "Coordinacion manages exams"
  on public.exams for all to authenticated
  using (public.current_user_role() = 'coordinacion');

-- EXAM QUESTIONS (Only Coordinacion & Profesores can read raw table with answers; students use RPC)
create policy "Coordinacion and profesores read exam questions"
  on public.exam_questions for select to authenticated
  using (public.current_user_role() in ('coordinacion', 'profesor'));

create policy "Coordinacion manages exam questions"
  on public.exam_questions for all to authenticated
  using (public.current_user_role() = 'coordinacion');

-- EXAM ATTEMPTS
create policy "Students read own attempts; staff read all"
  on public.exam_attempts for select to authenticated
  using (
    student_id = auth.uid()
    or public.current_user_role() in ('coordinacion', 'profesor')
  );

-- SURVEYS
create policy "Published surveys readable by target role or coordinacion"
  on public.surveys for select to authenticated
  using (
    public.current_user_role() = 'coordinacion'
    or (
      is_published = true
      and (target_role = 'all' or target_role = public.current_user_role())
    )
  );

create policy "Coordinacion manages surveys"
  on public.surveys for all to authenticated
  using (public.current_user_role() = 'coordinacion');

-- SURVEY QUESTIONS
create policy "Survey questions readable if survey is accessible"
  on public.survey_questions for select to authenticated
  using (
    exists (
      select 1 from public.surveys s
      where s.id = survey_questions.survey_id
        and (
          public.current_user_role() = 'coordinacion'
          or (s.is_published = true and (s.target_role = 'all' or s.target_role = public.current_user_role()))
        )
    )
  );

create policy "Coordinacion manages survey questions"
  on public.survey_questions for all to authenticated
  using (public.current_user_role() = 'coordinacion');

-- SURVEY SUBMISSIONS
create policy "Users read own submissions; coordinacion reads all"
  on public.survey_submissions for select to authenticated
  using (user_id = auth.uid() or public.current_user_role() = 'coordinacion');

create policy "Users insert own submission"
  on public.survey_submissions for insert to authenticated
  with check (user_id = auth.uid());

-- SURVEY RESPONSES (Only Coordinacion can view survey results!)
create policy "Only coordinacion reads survey responses"
  on public.survey_responses for select to authenticated
  using (public.current_user_role() = 'coordinacion');

create policy "Authenticated users submit survey responses"
  on public.survey_responses for insert to authenticated
  with check (true);

-- ============================================================================
-- FUNCTIONS & TRIGGERS
-- ============================================================================

-- Auto-create profile and auto-enroll student into active course on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_full_name text;
  v_course_id uuid;
  v_course_title text;
begin
  v_role := coalesce(new.raw_user_meta_data->>'role', 'alumno');
  if v_role not in ('coordinacion', 'profesor', 'alumno') then
    v_role := 'alumno';
  end if;

  v_full_name := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1));

  insert into public.profiles (id, full_name, email, role)
  values (new.id, v_full_name, new.email, v_role)
  on conflict (id) do nothing;

  -- If alumno, auto-enroll in active course and send immediate enrollment notification
  if v_role = 'alumno' then
    select id, title into v_course_id, v_course_title
    from public.courses
    where is_active = true
    order by created_at asc
    limit 1;

    if v_course_id is not null then
      insert into public.enrollments (course_id, user_id, role)
      values (v_course_id, new.id, 'alumno')
      on conflict (course_id, user_id) do nothing;

      insert into public.notifications (user_id, course_id, type, title, message, link_url)
      values (
        new.id,
        v_course_id,
        'enrollment',
        '¡Inscripción confirmada!',
        'Ya estás inscripto/a en ' || v_course_title || '. Tu cuenta fue generada automáticamente y ya tenés acceso completo al Campus.',
        '/campus'
      );
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Safe RPC: Fetch exam questions for students WITHOUT exposing correct_option_index
create or replace function public.get_exam_questions_for_student(p_exam_id uuid)
returns table (
  id uuid,
  order_index integer,
  question_text text,
  options jsonb
)
language sql
security definer
set search_path = public
as $$
  select eq.id, eq.order_index, eq.question_text, eq.options
  from public.exam_questions eq
  join public.exams e on e.id = eq.exam_id
  where eq.exam_id = p_exam_id
    and (e.is_published = true or public.current_user_role() in ('coordinacion', 'profesor'))
  order by eq.order_index asc;
$$;

-- Safe RPC: Submit & auto-grade exam attempt (up to max_attempts = 3)
create or replace function public.submit_exam_attempt(
  p_exam_id uuid,
  p_answers jsonb
)
returns public.exam_attempts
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
    select id, order_index, question_text, options, correct_option_index, explanation
    from public.exam_questions
    where exam_id = p_exam_id
    order by order_index asc
  loop
    v_total := v_total + 1;
    v_selected := null;
    if p_answers ? (v_q.id::text) then
      v_selected := (p_answers->>(v_q.id::text))::integer;
    end if;

    v_is_correct := (v_selected is not null and v_selected = v_q.correct_option_index);
    if v_is_correct then
      v_correct := v_correct + 1;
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

  if v_total = 0 then
    raise exception 'El examen no tiene preguntas cargadas';
  end if;

  v_score := round((v_correct::numeric / v_total::numeric) * 100, 2);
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

-- Helper RPC for Coordinacion & Profesores to notify all enrolled students
create or replace function public.notify_course_students(
  p_course_id uuid,
  p_type text,
  p_title text,
  p_message text,
  p_link_url text default '/campus'
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if public.current_user_role() not in ('coordinacion', 'profesor') then
    raise exception 'No autorizado';
  end if;

  insert into public.notifications (user_id, course_id, type, title, message, link_url)
  select e.user_id, p_course_id, p_type, p_title, p_message, p_link_url
  from public.enrollments e
  where e.course_id = p_course_id and e.role = 'alumno';

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ============================================================================
-- STORAGE BUCKET FOR COURSE RESOURCES
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('course-resources', 'course-resources', false)
on conflict (id) do nothing;

create policy "Authenticated users read course resources"
  on storage.objects for select to authenticated
  using (bucket_id = 'course-resources');

create policy "Coordinacion and profesores upload course resources"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'course-resources'
    and public.current_user_role() in ('coordinacion', 'profesor')
  );

create policy "Coordinacion deletes any resource; profesores delete own folder"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'course-resources'
    and (
      public.current_user_role() = 'coordinacion'
      or (public.current_user_role() = 'profesor' and (storage.foldername(name))[1] = auth.uid()::text)
    )
  );

-- ============================================================================
-- SEED INITIAL COURSE
-- ============================================================================
insert into public.courses (title, code, edition, description, is_active)
select
  'Alfabetización en Inteligencia Artificial',
  'EsencIA',
  '2026',
  'Campus oficial del curso Alfabetización en Inteligencia Artificial (EsencIA). Accedé a clases, repositorio de recursos, autoevaluaciones y encuestas.',
  true
where not exists (select 1 from public.courses where code = 'EsencIA');
