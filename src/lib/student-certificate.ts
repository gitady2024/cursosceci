import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';

export interface StudentCertificateStatus {
  available: boolean;
  downloadedAt: string | null;
}

export async function getStudentCertificateStatus(
  fallbackClient: SupabaseClient,
  cohortId: string,
  courseId: string,
  studentId: string
): Promise<StudentCertificateStatus | null> {
  const db: SupabaseClient =
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_URL
      ? createAdminClient()
      : fallbackClient;

  const { data: issue } = await db
    .from('certificate_issues')
    .select('*')
    .eq('cohort_id', cohortId)
    .eq('student_id', studentId)
    .maybeSingle<{
      id: string;
      student_downloaded_at?: string | null;
    }>();

  if (issue) {
    return {
      available: true,
      downloadedAt: issue.student_downloaded_at ?? null,
    };
  }

  // If not yet issued via email, check if template exists and student meets all 4 requirements
  const { data: tpl } = await db
    .from('certificate_templates')
    .select('id')
    .eq('cohort_id', cohortId)
    .maybeSingle<{ id: string }>();

  if (!tpl) return null;

  const [{ data: enr }, { data: exams }, { data: surveys }] = await Promise.all([
    db
      .from('enrollments')
      .select('class_1_attended, class_2_attended')
      .eq('cohort_id', cohortId)
      .eq('user_id', studentId)
      .maybeSingle<{
        class_1_attended?: boolean;
        class_2_attended?: boolean;
      }>(),
    db.from('exams').select('id').eq('course_id', courseId),
    db.from('surveys').select('id').eq('course_id', courseId),
  ]);

  if (!enr?.class_1_attended || !enr?.class_2_attended) {
    return null;
  }

  const examIds = (exams ?? []).map((e) => e.id as string);
  const surveyIds = (surveys ?? []).map((s) => s.id as string);
  if (examIds.length === 0 || surveyIds.length === 0) {
    return null;
  }

  const [{ data: passedAttempt }, { data: surveySub }] = await Promise.all([
    db
      .from('exam_attempts')
      .select('id')
      .in('exam_id', examIds)
      .eq('student_id', studentId)
      .eq('passed', true)
      .limit(1)
      .maybeSingle(),
    db
      .from('survey_submissions')
      .select('id')
      .in('survey_id', surveyIds)
      .eq('user_id', studentId)
      .limit(1)
      .maybeSingle(),
  ]);

  if (!passedAttempt || !surveySub) {
    return null;
  }

  return {
    available: true,
    downloadedAt: null,
  };
}
