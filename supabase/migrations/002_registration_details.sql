-- ============================================================================
-- Migration 002: Add Google Form registration fields to public.profiles
-- ============================================================================

alter table public.profiles
  add column if not exists preferred_day text,
  add column if not exists preferred_schedule text,
  add column if not exists dni text,
  add column if not exists age integer,
  add column if not exists phone text,
  add column if not exists department text,
  add column if not exists locality text,
  add column if not exists study_place text,
  add column if not exists is_working text,
  add column if not exists has_device_internet text,
  add column if not exists has_digital_skills text,
  add column if not exists has_ai_knowledge text,
  add column if not exists referral_source text;

-- Update handle_new_user() to persist registration metadata into public.profiles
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
