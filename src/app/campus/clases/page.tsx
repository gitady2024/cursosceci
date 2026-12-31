import { Suspense } from 'react';
import { CampusPageFallback } from '@/components/CampusPageFallback';
import { ClassworkManager } from '@/components/ClassworkManager';
import { getCampusContext } from '@/lib/campus-data';
import type {
  CourseModule,
  Profile,
  Resource,
  WorkspaceRoom,
} from '@/types/database';

async function ClasesContent() {
  const { supabase, profile, course, cohort } = await getCampusContext();
  const isStaff =
    profile.role === 'coordinacion' || profile.role === 'profesor';

  let modQuery = course
    ? supabase
        .from('modules')
        .select(
          '*, workspace_rooms(*), teacher:teacher_id(id, full_name, email)'
        )
        .eq('course_id', course.id)
    : null;
  if (modQuery && cohort) {
    modQuery = modQuery.or(`cohort_id.eq.${cohort.id},cohort_id.is.null`);
  }

  let resQuery = course
    ? supabase
        .from('resources')
        .select('*, profiles:author_id(id, full_name, role)')
        .eq('course_id', course.id)
    : null;
  if (resQuery && cohort) {
    resQuery = resQuery.or(`cohort_id.eq.${cohort.id},cohort_id.is.null`);
  }

  const [
    { data: modules },
    { data: resources },
    { data: rooms },
    { data: teachers },
  ] = await Promise.all([
    modQuery
      ? modQuery
          .order('order_index', { ascending: true })
          .returns<CourseModule[]>()
      : Promise.resolve({ data: [] as CourseModule[] }),
    resQuery
      ? resQuery
          .order('created_at', { ascending: false })
          .returns<Resource[]>()
      : Promise.resolve({ data: [] as Resource[] }),
    isStaff
      ? supabase
          .from('workspace_rooms')
          .select('*')
          .order('name', { ascending: true })
          .returns<WorkspaceRoom[]>()
      : Promise.resolve({ data: [] as WorkspaceRoom[] }),
    profile.role === 'coordinacion'
      ? supabase
          .from('profiles')
          .select('id, full_name, email, role, teaching_schedule')
          .eq('role', 'profesor')
          .order('full_name', { ascending: true })
          .returns<Profile[]>()
      : Promise.resolve({ data: [] as Profile[] }),
  ]);

  return (
    <ClassworkManager
      profile={profile}
      course={course}
      cohortId={cohort?.id ?? null}
      initialModules={modules ?? []}
      resources={resources ?? []}
      initialRooms={rooms ?? []}
      teachers={teachers ?? []}
    />
  );
}

export default function ClasesPage() {
  return (
    <Suspense fallback={<CampusPageFallback />}>
      <ClasesContent />
    </Suspense>
  );
}
