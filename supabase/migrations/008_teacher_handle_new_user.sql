-- ============================================================================
-- Migration 008: Persist teaching_schedule and teacher enrollment in handle_new_user
-- ============================================================================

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

  insert into public.profiles (
    id, full_name, email, role,
    preferred_day, preferred_schedule, dni, age, phone,
    department, locality, study_place, is_working,
    has_device_internet, has_digital_skills, has_ai_knowledge, referral_source,
    teaching_schedule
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
    v_teaching_schedule
  )
  on conflict (id) do nothing;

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

    if v_course_id is not null and v_cohort_id is not null then
      insert into public.enrollments (course_id, cohort_id, user_id, role)
      values (v_course_id, v_cohort_id, new.id, v_role)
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
  end if;

  return new;
end;
$$;
