-- ============================================================================
-- Migration 022: Certificate templates and issued certificates tracking
-- ============================================================================

create table if not exists public.certificate_templates (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null unique references public.cohorts(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  image_path text not null,
  text_template text not null default '<<Nombre Completo>> , DNI <<DNI>>',
  text_y_percent numeric(5,2) not null default 37.50,
  font_size integer not null default 22,
  text_color text not null default '#5b84b1',
  cover_placeholder boolean not null default true,
  drive_folder_id text,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.certificate_issues (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  drive_file_id text,
  drive_file_url text,
  email_sent boolean not null default false,
  issued_by uuid references public.profiles(id) on delete set null,
  issued_at timestamptz not null default now(),
  unique (cohort_id, student_id)
);

create index if not exists idx_certificate_issues_cohort
  on public.certificate_issues(cohort_id);

alter table public.certificate_templates enable row level security;
alter table public.certificate_issues enable row level security;

drop policy if exists "Coordinacion manage certificate templates" on public.certificate_templates;
create policy "Coordinacion manage certificate templates"
  on public.certificate_templates for all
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

drop policy if exists "Coordinacion manage certificate issues" on public.certificate_issues;
create policy "Coordinacion manage certificate issues"
  on public.certificate_issues for all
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

drop policy if exists "Students read own certificate issues" on public.certificate_issues;
create policy "Students read own certificate issues"
  on public.certificate_issues for select
  using (student_id = auth.uid());
