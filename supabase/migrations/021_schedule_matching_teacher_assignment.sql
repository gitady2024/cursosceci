-- ============================================================================
-- Migration 021: Schedule-aware teacher auto-assignment respecting cohort caps
-- ============================================================================

create or replace function public.normalize_es_text(p_text text)
returns text
language sql
immutable
as $$
  select translate(
    lower(trim(coalesce(p_text, ''))),
    'áéíóúüñ',
    'aeiouun'
  );
$$;

create or replace function public.teacher_matches_student_schedule(
  p_teaching_schedule jsonb,
  p_preferred_day text,
  p_preferred_schedule text
)
returns boolean
language plpgsql
immutable
as $$
declare
  v_day text := public.normalize_es_text(p_preferred_day);
  v_sched text := public.normalize_es_text(p_preferred_schedule);
  v_any_day boolean;
  v_any_sched boolean;
  v_slot jsonb;
  v_slot_day text;
  v_slot_sched text;
begin
  v_any_day := (v_day = '' or v_day like '%cualquiera%');
  v_any_sched := (v_sched = '' or v_sched like '%cualquiera%');

  if v_any_day and v_any_sched then
    return true;
  end if;

  if p_teaching_schedule is null or jsonb_typeof(p_teaching_schedule) <> 'array' then
    return false;
  end if;

  for v_slot in select * from jsonb_array_elements(p_teaching_schedule)
  loop
    v_slot_day := public.normalize_es_text(v_slot->>'day');
    v_slot_sched := public.normalize_es_text(v_slot->>'schedule');

    if (v_any_day or v_slot_day = v_day)
       and (
         v_any_sched
         or v_slot_sched = v_sched
         or (v_slot_sched <> '' and position(v_slot_sched in v_sched) > 0)
         or (v_sched <> '' and position(v_sched in v_slot_sched) > 0)
       ) then
      return true;
    end if;
  end loop;

  return false;
end;
$$;

create or replace function public.pick_available_teacher_for_cohort(
  p_cohort_id uuid,
  p_preferred_day text default null,
  p_preferred_schedule text default null
)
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
    and public.teacher_matches_student_schedule(
      t.teaching_schedule,
      p_preferred_day,
      p_preferred_schedule
    )
    and (
      coalesce(ct.max_students, c.max_students_per_teacher) is null
      or coalesce(tc.student_count, 0) < coalesce(ct.max_students, c.max_students_per_teacher)
    )
  order by random()
  limit 1;
$$;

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
  v_preferred_day text;
  v_preferred_schedule text;
begin
  v_role := coalesce(new.raw_user_meta_data->>'role', 'alumno');
  if v_role not in ('coordinacion', 'profesor', 'alumno') then
    v_role := 'alumno';
  end if;

  v_full_name := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1));
  v_preferred_day := nullif(trim(new.raw_user_meta_data->>'preferred_day'), '');
  v_preferred_schedule := nullif(trim(new.raw_user_meta_data->>'preferred_schedule'), '');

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
      v_assigned_teacher_id := public.pick_available_teacher_for_cohort(
        v_cohort_id,
        v_preferred_day,
        v_preferred_schedule
      );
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
    v_preferred_day,
    v_preferred_schedule,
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
