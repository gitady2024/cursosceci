-- ============================================================================
-- Migration 020: Cohort teachers, max students per teacher, auto-assignment,
-- and forced password change flag (must_change_password)
-- ============================================================================

alter table public.profiles
  add column if not exists must_change_password boolean not null default false;

alter table public.cohorts
  add column if not exists max_students_per_teacher integer;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'cohorts_max_students_per_teacher_check'
  ) then
    alter table public.cohorts
      add constraint cohorts_max_students_per_teacher_check
      check (max_students_per_teacher is null or max_students_per_teacher > 0);
  end if;
end $$;

create table if not exists public.cohort_teachers (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  is_active boolean not null default false,
  max_students integer check (max_students is null or max_students > 0),
  invited_at timestamptz,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cohort_id, teacher_id)
);

create index if not exists idx_cohort_teachers_cohort
  on public.cohort_teachers(cohort_id);

create index if not exists idx_cohort_teachers_teacher
  on public.cohort_teachers(teacher_id);

alter table public.cohort_teachers enable row level security;

drop policy if exists "Coordinacion manage cohort teachers" on public.cohort_teachers;
create policy "Coordinacion manage cohort teachers"
  on public.cohort_teachers for all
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

drop policy if exists "Teachers read own cohort assignments" on public.cohort_teachers;
create policy "Teachers read own cohort assignments"
  on public.cohort_teachers for select
  using (teacher_id = auth.uid());

-- Picks the active teacher with the fewest assigned students in p_cohort_id
-- who has not reached their individual or cohort-level max_students cap.
create or replace function public.pick_available_teacher_for_cohort(p_cohort_id uuid)
returns uuid
language sql
security definer
set search_path = public
as $$
  with cohort_cfg as (
    select id, max_students_per_teacher
    from public.cohorts
    where id = p_cohort_id
  ),
  teacher_counts as (
    select
      coalesce(e.assigned_teacher_id, p.assigned_teacher_id) as teacher_id,
      count(*)::int as student_count
    from public.enrollments e
    join public.profiles p on p.id = e.user_id
    where e.cohort_id = p_cohort_id
      and e.role = 'alumno'
      and coalesce(e.assigned_teacher_id, p.assigned_teacher_id) is not null
    group by 1
  )
  select ct.teacher_id
  from public.cohort_teachers ct
  join public.profiles t on t.id = ct.teacher_id
  join cohort_cfg c on c.id = ct.cohort_id
  left join teacher_counts tc on tc.teacher_id = ct.teacher_id
  where ct.cohort_id = p_cohort_id
    and ct.is_active = true
    and t.role = 'profesor'
    and (
      coalesce(ct.max_students, c.max_students_per_teacher) is null
      or coalesce(tc.student_count, 0) < coalesce(ct.max_students, c.max_students_per_teacher)
    )
  order by coalesce(tc.student_count, 0) asc, t.full_name asc, ct.created_at asc
  limit 1;
$$;

-- Update handle_new_user to persist must_change_password and auto-assign
-- active teachers respecting cohort capacity.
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
  v_teaching_schedule jsonb;
  v_must_change_password boolean;
  v_assigned_teacher_id uuid;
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

  begin
    v_teaching_schedule := new.raw_user_meta_data->'teaching_schedule';
  exception when others then
    v_teaching_schedule := null;
  end;

  begin
    v_must_change_password := coalesce((new.raw_user_meta_data->>'must_change_password')::boolean, false);
  exception when others then
    v_must_change_password := false;
  end;

  begin
    v_assigned_teacher_id := nullif(trim(new.raw_user_meta_data->>'assigned_teacher_id'), '')::uuid;
  exception when others then
    v_assigned_teacher_id := null;
  end;

  if v_role in ('alumno', 'profesor') then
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
      where ch.is_active = true and c.is_active = true
      order by ch.created_at asc
      limit 1;
    end if;

    if v_role = 'alumno' and v_cohort_id is not null and v_assigned_teacher_id is null then
      v_assigned_teacher_id := public.pick_available_teacher_for_cohort(v_cohort_id);
    end if;
  end if;

  insert into public.profiles (
    id, full_name, email, role,
    preferred_day, preferred_schedule, dni, age, phone,
    department, locality, study_place, is_working,
    has_device_internet, has_digital_skills, has_ai_knowledge, referral_source,
    teaching_schedule, must_change_password, assigned_teacher_id
  )
  values (
    new.id, v_full_name, new.email, v_role,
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
    nullif(trim(new.raw_user_meta_data->>'referral_source'), ''),
    v_teaching_schedule,
    v_must_change_password,
    v_assigned_teacher_id
  )
  on conflict (id) do nothing;

  if v_role in ('alumno', 'profesor') and v_course_id is not null and v_cohort_id is not null then
    insert into public.enrollments (course_id, cohort_id, user_id, role, assigned_teacher_id)
    values (v_course_id, v_cohort_id, new.id, v_role, case when v_role = 'alumno' then v_assigned_teacher_id else null end)
    on conflict (cohort_id, user_id) do nothing;

    if v_role = 'alumno' then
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
