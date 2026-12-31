import { Suspense } from 'react';
import { CampusPageFallback } from '@/components/CampusPageFallback';
import { ExamCenter } from '@/components/ExamCenter';
import { getCampusContext } from '@/lib/campus-data';
import type { CourseModule, Exam, ExamAttempt } from '@/types/database';

async function ExamenesContent() {
  const { supabase, profile, course, cohort } = await getCampusContext();

  let modQuery = course
    ? supabase.from('modules').select('*').eq('course_id', course.id)
    : null;
  if (modQuery && cohort) {
    modQuery = modQuery.or(`cohort_id.eq.${cohort.id},cohort_id.is.null`);
  }

  let examQuery = course
    ? supabase.from('exams').select('*').eq('course_id', course.id)
    : null;
  if (examQuery && cohort) {
    examQuery = examQuery.or(`cohort_id.eq.${cohort.id},cohort_id.is.null`);
  }

  const [{ data: modules }, { data: exams }, { data: attempts }] =
    await Promise.all([
      modQuery
        ? modQuery
            .order('order_index', { ascending: true })
            .returns<CourseModule[]>()
        : Promise.resolve({ data: [] }),
      examQuery
        ? examQuery
            .order('created_at', { ascending: false })
            .returns<Exam[]>()
        : Promise.resolve({ data: [] }),
      supabase
        .from('exam_attempts')
        .select('*')
        .order('submitted_at', { ascending: false })
        .returns<ExamAttempt[]>(),
    ]);

  return (
    <ExamCenter
      profile={profile}
      course={course}
      cohortId={cohort?.id ?? null}
      modules={modules ?? []}
      initialExams={exams ?? []}
      initialAttempts={attempts ?? []}
    />
  );
}

export default function ExamenesPage() {
  return (
    <Suspense fallback={<CampusPageFallback />}>
      <ExamenesContent />
    </Suspense>
  );
}
