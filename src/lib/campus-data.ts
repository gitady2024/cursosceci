import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import type { Cohort, Course, Notification, Profile } from '@/types/database';

export const COURSE_COOKIE_NAME = 'campus_course_id';
export const COHORT_COOKIE_NAME = 'campus_cohort_id';

export const getCampusContext = cache(async function getCampusContext() {
  await connection();
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (!userId) {
    redirect('/login');
  }

  const user = {
    id: userId,
    email:
      typeof claimsData?.claims?.email === 'string'
        ? claimsData.claims.email
        : undefined,
  };

  const cookieStore = await cookies();
  const selectedCourseId = cookieStore.get(COURSE_COOKIE_NAME)?.value;
  const selectedCohortId = cookieStore.get(COHORT_COOKIE_NAME)?.value;

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single<Profile>();

  if (!profile) {
    redirect('/login');
  }

  let allCourseCohorts: Cohort[] = [];
  let availableCourses: Course[] = [];

  if (profile.role === 'coordinacion') {
    const [{ data: coursesData }, { data: cohortsData }] = await Promise.all([
      supabase
        .from('courses')
        .select('*')
        .order('created_at', { ascending: true })
        .returns<Course[]>(),
      supabase
        .from('cohorts')
        .select('*, courses(*)')
        .order('created_at', { ascending: true })
        .returns<Cohort[]>(),
    ]);
    availableCourses = coursesData ?? [];
    allCourseCohorts = cohortsData ?? [];
  } else {
    const { data: myEnrollments } = await supabase
      .from('enrollments')
      .select('course_id, cohort_id')
      .eq('user_id', userId);

    const cohortIds = (myEnrollments ?? [])
      .map((e: { cohort_id: string | null }) => e.cohort_id)
      .filter((id: string | null): id is string => Boolean(id));

    const courseIds = Array.from(
      new Set(
        (myEnrollments ?? [])
          .map((e: { course_id: string | null }) => e.course_id)
          .filter((id: string | null): id is string => Boolean(id))
      )
    );

    const [{ data: enrolledCourses }, { data: enrolledCohorts }] =
      await Promise.all([
        courseIds.length > 0
          ? supabase
              .from('courses')
              .select('*')
              .in('id', courseIds)
              .order('created_at', { ascending: true })
              .returns<Course[]>()
          : Promise.resolve({ data: [] as Course[] }),
        cohortIds.length > 0
          ? supabase
              .from('cohorts')
              .select('*, courses(*)')
              .in('id', cohortIds)
              .order('created_at', { ascending: true })
              .returns<Cohort[]>()
          : Promise.resolve({ data: [] as Cohort[] }),
      ]);
    availableCourses = enrolledCourses ?? [];
    allCourseCohorts = enrolledCohorts ?? [];

    if (availableCourses.length === 0) {
      const { data: activeCourses } = await supabase
        .from('courses')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .returns<Course[]>();
      availableCourses = activeCourses ?? [];
    }

    if (allCourseCohorts.length === 0 && availableCourses[0]) {
      const { data: activeCohorts } = await supabase
        .from('cohorts')
        .select('*, courses(*)')
        .eq('course_id', availableCourses[0].id)
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .returns<Cohort[]>();
      allCourseCohorts = activeCohorts ?? [];
    }
  }

  const course =
    availableCourses.find((c) => c.id === selectedCourseId) ??
    availableCourses.find((c) => c.is_active) ??
    availableCourses[0] ??
    null;

  const availableCohorts = course
    ? allCourseCohorts.filter((ch) => ch.course_id === course.id)
    : allCourseCohorts;

  const cohort =
    availableCohorts.find((c) => c.id === selectedCohortId) ??
    availableCohorts[0] ??
    null;

  return {
    supabase,
    user,
    profile,
    course,
    cohort,
    availableCohorts,
  };
});

export const getCampusLayoutContext = cache(
  async function getCampusLayoutContext() {
    const context = await getCampusContext();
    const { supabase, user, profile, cohort } = context;

    const needsPendingCount =
      Boolean(cohort) &&
      (profile.role === 'profesor' || profile.role === 'coordinacion');

    let consultationsQuery = needsPendingCount
      ? supabase
          .from('consultations')
          .select('id', { count: 'exact', head: true })
          .eq('cohort_id', cohort!.id)
          .eq('status', 'abierta')
      : null;

    if (consultationsQuery && profile.role === 'profesor') {
      consultationsQuery = consultationsQuery.eq('teacher_id', user.id);
    }

    const [{ data: notifications }, consultationsResult] = await Promise.all([
      supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20)
        .returns<Notification[]>(),
      consultationsQuery
        ? consultationsQuery
        : Promise.resolve({ count: 0 }),
    ]);

    return {
      ...context,
      notifications: notifications ?? [],
      pendingConsultationsCount: consultationsResult.count ?? 0,
    };
  }
);
