import { Suspense } from 'react';
import { CampusPageFallback } from '@/components/CampusPageFallback';
import { StreamBoard } from '@/components/StreamBoard';
import { getCampusContext } from '@/lib/campus-data';
import type { Announcement, CourseModule } from '@/types/database';

async function CampusHomeContent() {
  const { supabase, profile, course, cohort } = await getCampusContext();

  let annQuery = course
    ? supabase
        .from('announcements')
        .select('*, profiles:author_id(id, full_name, role)')
        .eq('course_id', course.id)
    : null;
  if (annQuery && cohort) {
    annQuery = annQuery.or(`cohort_id.eq.${cohort.id},cohort_id.is.null`);
  }

  let modQuery = course
    ? supabase
        .from('modules')
        .select('*')
        .eq('course_id', course.id)
        .not('class_date', 'is', null)
    : null;
  if (modQuery && cohort) {
    modQuery = modQuery.or(`cohort_id.eq.${cohort.id},cohort_id.is.null`);
  }

  const [{ data: announcements }, { data: modules }] = await Promise.all([
    annQuery
      ? annQuery
          .order('is_pinned', { ascending: false })
          .order('created_at', { ascending: false })
          .returns<Announcement[]>()
      : Promise.resolve({ data: [] }),
    modQuery
      ? modQuery
          .order('class_date', { ascending: true })
          .limit(5)
          .returns<CourseModule[]>()
      : Promise.resolve({ data: [] }),
  ]);

  return (
    <StreamBoard
      profile={profile}
      course={course}
      cohortId={cohort?.id ?? null}
      initialAnnouncements={announcements ?? []}
      upcomingModules={modules ?? []}
    />
  );
}

export default function CampusHomePage() {
  return (
    <Suspense fallback={<CampusPageFallback />}>
      <CampusHomeContent />
    </Suspense>
  );
}
