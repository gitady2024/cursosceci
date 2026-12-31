-- ============================================================================
-- Migration 016: Private student <-> assigned teacher consultations
-- ============================================================================

create table if not exists public.consultations (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  cohort_id uuid references public.cohorts(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null,
  status text not null check (status in ('abierta', 'respondida', 'cerrada')) default 'abierta',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.consultation_messages (
  id uuid primary key default gen_random_uuid(),
  consultation_id uuid not null references public.consultations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

alter table public.consultations enable row level security;
alter table public.consultation_messages enable row level security;

-- Policies for consultations
drop policy if exists "Students read own consultations" on public.consultations;
create policy "Students read own consultations"
  on public.consultations for select
  to authenticated
  using (student_id = auth.uid());

drop policy if exists "Students create consultations to assigned teacher" on public.consultations;
create policy "Students create consultations to assigned teacher"
  on public.consultations for insert
  to authenticated
  with check (
    student_id = auth.uid()
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.assigned_teacher_id = consultations.teacher_id
    )
  );

drop policy if exists "Teachers read and update assigned consultations" on public.consultations;
create policy "Teachers read and update assigned consultations"
  on public.consultations for select
  to authenticated
  using (teacher_id = auth.uid());

drop policy if exists "Teachers update assigned consultations" on public.consultations;
create policy "Teachers update assigned consultations"
  on public.consultations for update
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

drop policy if exists "Coordinacion reads all consultations" on public.consultations;
create policy "Coordinacion reads all consultations"
  on public.consultations for select
  to authenticated
  using (public.current_user_role() = 'coordinacion');

-- Policies for consultation_messages
drop policy if exists "Participants and coordinacion read messages" on public.consultation_messages;
create policy "Participants and coordinacion read messages"
  on public.consultation_messages for select
  to authenticated
  using (
    public.current_user_role() = 'coordinacion'
    or exists (
      select 1 from public.consultations c
      where c.id = consultation_messages.consultation_id
        and (c.student_id = auth.uid() or c.teacher_id = auth.uid())
    )
  );

drop policy if exists "Participants send messages" on public.consultation_messages;
create policy "Participants send messages"
  on public.consultation_messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.consultations c
      where c.id = consultation_messages.consultation_id
        and (c.student_id = auth.uid() or c.teacher_id = auth.uid())
    )
  );

-- Trigger: update consultation status/updated_at and notify recipient
create or replace function public.handle_consultation_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cons public.consultations%rowtype;
  v_sender_name text;
  v_recipient_id uuid;
  v_notif_title text;
begin
  select * into v_cons
  from public.consultations
  where id = new.consultation_id;

  if not found then
    return new;
  end if;

  select full_name into v_sender_name
  from public.profiles
  where id = new.sender_id;

  if new.sender_id = v_cons.teacher_id then
    update public.consultations
    set status = 'respondida',
        updated_at = now()
    where id = v_cons.id;

    v_recipient_id := v_cons.student_id;
    v_notif_title := 'Respuesta a tu consulta: ' || v_cons.subject;
  else
    update public.consultations
    set status = case when status = 'cerrada' then 'abierta' else 'abierta' end,
        updated_at = now()
    where id = v_cons.id;

    v_recipient_id := v_cons.teacher_id;
    v_notif_title := 'Nueva consulta de ' || coalesce(v_sender_name, 'Alumno/a');
  end if;

  insert into public.notifications (
    user_id, course_id, cohort_id, type, title, message, link_url
  ) values (
    v_recipient_id,
    v_cons.course_id,
    v_cons.cohort_id,
    'general',
    v_notif_title,
    left(new.body, 140),
    '/campus/consultas'
  );

  return new;
end;
$$;

drop trigger if exists on_consultation_message_inserted on public.consultation_messages;
create trigger on_consultation_message_inserted
  after insert on public.consultation_messages
  for each row execute procedure public.handle_consultation_message();
