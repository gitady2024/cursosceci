import { Suspense } from 'react';
import { CampusPageFallback } from '@/components/CampusPageFallback';
import { StreamBoard } from '@/components/StreamBoard';
import { getCampusContext } from '@/lib/campus-data';
import { getStudentCertificateStatus } from '@/lib/student-certificate';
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

  const [{ data: announcements }, { data: modules }, studentCertRes] =
    await Promise.all([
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
      profile.role === 'alumno' && cohort?.id && course?.id
        ? getStudentCertificateStatus(
            supabase,
            cohort.id,
            course.id,
            profile.id
          )
        : Promise.resolve(null),
    ]);

  const studentCertificate =
    profile.role === 'alumno' && studentCertRes
      ? {
          issuedAt: new Date().toISOString(),
          studentDownloadedAt: studentCertRes.downloadedAt,
        }
      : null;

  return (
    <StreamBoard
      profile={profile}
      course={course}
      cohortId={cohort?.id ?? null}
      initialAnnouncements={announcements ?? []}
      upcomingModules={modules ?? []}
      studentCertificate={studentCertificate}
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
