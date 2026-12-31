import { Suspense } from 'react';
import { CampusPageFallback } from '@/components/CampusPageFallback';
import { ResourceRepository } from '@/components/ResourceRepository';
import { getCampusContext } from '@/lib/campus-data';
import type { CourseModule, Resource } from '@/types/database';

async function RecursosContent() {
  const { supabase, profile, course, cohort } = await getCampusContext();

  let modQuery = course
    ? supabase.from('modules').select('*').eq('course_id', course.id)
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

  const [{ data: modules }, { data: resources }] = await Promise.all([
    modQuery
      ? modQuery
          .order('order_index', { ascending: true })
          .returns<CourseModule[]>()
      : Promise.resolve({ data: [] }),
    resQuery
      ? resQuery
          .order('created_at', { ascending: false })
          .returns<Resource[]>()
      : Promise.resolve({ data: [] }),
  ]);

  return (
    <ResourceRepository
      profile={profile}
      course={course}
      cohortId={cohort?.id ?? null}
      modules={modules ?? []}
      initialResources={resources ?? []}
    />
  );
}

export default function RecursosPage() {
  return (
    <Suspense fallback={<CampusPageFallback />}>
      <RecursosContent />
    </Suspense>
  );
}
