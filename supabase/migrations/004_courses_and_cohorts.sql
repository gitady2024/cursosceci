-- ============================================================================
-- Migration 004: Multi-course and multi-cohort support
-- ============================================================================

-- 1. COHORTS TABLE
create table if not exists public.cohorts (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  name text not null,
  code text not null unique,
  start_date date,
  end_date date,
  is_active boolean not null default true,
  is_open_for_enrollment boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.cohorts enable row level security;

drop policy if exists "Coordinacion can manage all cohorts" on public.cohorts;
create policy "Coordinacion can manage all cohorts"
  on public.cohorts for all
  to authenticated
  using (public.current_user_role() = 'coordinacion')
  with check (public.current_user_role() = 'coordinacion');

drop policy if exists "Cohorts readable by authenticated and anon for enrollment" on public.cohorts;
create policy "Cohorts readable by authenticated and anon for enrollment"
  on public.cohorts for select
  to anon, authenticated
  using (
    is_active = true
    or is_open_for_enrollment = true
    or public.current_user_role() = 'coordinacion'
  );

drop policy if exists "Active courses readable by anon for enrollment" on public.courses;
create policy "Active courses readable by anon for enrollment"
  on public.courses for select
  to anon
  using (is_active = true);

-- 2. ADD cohort_id TO ENROLLMENTS AND CAMPUS TABLES
alter table public.enrollments
  add column if not exists cohort_id uuid references public.cohorts(id) on delete cascade,
  add column if not exists assigned_teacher_id uuid references public.profiles(id) on delete set null;

alter table public.modules
  add column if not exists cohort_id uuid references public.cohorts(id) on delete cascade;

alter table public.resources
  add column if not exists cohort_id uuid references public.cohorts(id) on delete cascade;

alter table public.announcements
  add column if not exists cohort_id uuid references public.cohorts(id) on delete cascade;

alter table public.exams
  add column if not exists cohort_id uuid references public.cohorts(id) on delete cascade;

alter table public.surveys
  add column if not exists cohort_id uuid references public.cohorts(id) on delete cascade;

alter table public.notifications
  add column if not exists cohort_id uuid references public.cohorts(id) on delete cascade;

-- 3. MIGRATE EXISTING COURSE DATA INTO AN INITIAL COHORT
do $$
declare
  v_course record;
  v_cohort_id uuid;
begin
  for v_course in select id, code, edition from public.courses loop
    select id into v_cohort_id
    from public.cohorts
    where course_id = v_course.id
    order by created_at asc
    limit 1;

    if v_cohort_id is null then
      insert into public.cohorts (course_id, name, code, is_active, is_open_for_enrollment)
      values (
        v_course.id,
        '8va. Cohorte (' || coalesce(nullif(trim(v_course.edition), ''), '2026') || ')',
        upper(regexp_replace(coalesce(v_course.code, 'CURSO'), '[^a-zA-Z0-9]', '', 'g')) || '-C8',
        true,
        true
      )
      returning id into v_cohort_id;
    end if;

    update public.enrollments set cohort_id = v_cohort_id where course_id = v_course.id and cohort_id is null;
    update public.modules set cohort_id = v_cohort_id where course_id = v_course.id and cohort_id is null;
    update public.resources set cohort_id = v_cohort_id where course_id = v_course.id and cohort_id is null;
    update public.announcements set cohort_id = v_cohort_id where course_id = v_course.id and cohort_id is null;
    update public.exams set cohort_id = v_cohort_id where course_id = v_course.id and cohort_id is null;
    update public.surveys set cohort_id = v_cohort_id where course_id = v_course.id and cohort_id is null;
    update public.notifications set cohort_id = v_cohort_id where course_id = v_course.id and cohort_id is null;
  end loop;
end;
$$;

-- Replace unique(course_id, user_id) with unique(cohort_id, user_id) so a user can enroll in multiple cohorts of the same course
alter table public.enrollments drop constraint if exists enrollments_course_id_user_id_key;
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'enrollments_cohort_id_user_id_key'
  ) then
    alter table public.enrollments add constraint enrollments_cohort_id_user_id_key unique (cohort_id, user_id);
  end if;
end;
$$;

-- 4. UPDATE handle_new_user() TO ENROLL INTO SELECTED COHORT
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
  v_cohort_id uuid;
  v_course_title text;
  v_cohort_name text;
  v_age integer;
begin
  v_role := coalesce(new.raw_user_meta_data->>'role', 'alumno');
  if v_role not in ('coordinacion', 'profesor', 'alumno') then
    v_role := 'alumno';
  end if;

  v_full_name := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1));

  begin
    v_age := nullif(trim(new.raw_user_meta_data->>'age'), '')::integer;
  exception when others then
    v_age := null;
  end;

  begin
    v_cohort_id := nullif(trim(new.raw_user_meta_data->>'cohort_id'), '')::uuid;
  exception when others then
    v_cohort_id := null;
  end;

  insert into public.profiles (
    id,
    full_name,
    email,
    role,
    preferred_day,
    preferred_schedule,
    dni,
    age,
    phone,
    department,
    locality,
    study_place,
    is_working,
    has_device_internet,
    has_digital_skills,
    has_ai_knowledge,
    referral_source
  )
  values (
    new.id,
    v_full_name,
    new.email,
    v_role,
    nullif(trim(new.raw_user_meta_data->>'preferred_day'), ''),
    nullif(trim(new.raw_user_meta_data->>'preferred_schedule'), ''),
    nullif(trim(new.raw_user_meta_data->>'dni'), ''),
    v_age,
    nullif(trim(new.raw_user_meta_data->>'phone'), ''),
    nullif(trim(new.raw_user_meta_data->>'department'), ''),
    nullif(trim(new.raw_user_meta_data->>'locality'), ''),
    nullif(trim(new.raw_user_meta_data->>'study_place'), ''),
    nullif(trim(new.raw_user_meta_data->>'is_working'), ''),
    nullif(trim(new.raw_user_meta_data->>'has_device_internet'), ''),
    nullif(trim(new.raw_user_meta_data->>'has_digital_skills'), ''),
    nullif(trim(new.raw_user_meta_data->>'has_ai_knowledge'), ''),
    nullif(trim(new.raw_user_meta_data->>'referral_source'), '')
  )
  on conflict (id) do nothing;

  if v_role = 'alumno' then
    if v_cohort_id is not null then
      select ch.id, ch.course_id, ch.name, c.title
      into v_cohort_id, v_course_id, v_cohort_name, v_course_title
      from public.cohorts ch
      join public.courses c on c.id = ch.course_id
      where ch.id = v_cohort_id
      limit 1;
    end if;

    if v_cohort_id is null then
      select ch.id, ch.course_id, ch.name, c.title
      into v_cohort_id, v_course_id, v_cohort_name, v_course_title
      from public.cohorts ch
      join public.courses c on c.id = ch.course_id
      where ch.is_active = true and ch.is_open_for_enrollment = true and c.is_active = true
      order by ch.created_at asc
      limit 1;
    end if;

    if v_course_id is not null and v_cohort_id is not null then
      insert into public.enrollments (course_id, cohort_id, user_id, role)
      values (v_course_id, v_cohort_id, new.id, 'alumno')
      on conflict (cohort_id, user_id) do nothing;

      insert into public.notifications (user_id, course_id, cohort_id, type, title, message, link_url)
      values (
        new.id,
        v_course_id,
        v_cohort_id,
        'enrollment',
        '¡Inscripción confirmada!',
        'Ya estás inscripto/a en ' || v_course_title || ' (' || v_cohort_name || '). Ya tenés acceso al Campus.',
        '/campus'
      );
    end if;
  end if;

  return new;
end;
$$;
