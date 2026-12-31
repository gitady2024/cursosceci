import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { CampusPageFallback } from '@/components/CampusPageFallback';
import { ReportsCenter } from '@/components/ReportsCenter';
import { getCampusContext } from '@/lib/campus-data';
import type {
  Enrollment,
  Exam,
  ExamAttempt,
  Profile,
  Survey,
  SurveyQuestion,
  SurveyResponse,
} from '@/types/database';

async function InformesContent() {
  const { supabase, profile, course, cohort } = await getCampusContext();

  if (profile.role !== 'coordinacion') {
    redirect('/campus');
  }

  let examsQuery = course
    ? supabase.from('exams').select('*').eq('course_id', course.id)
    : null;
  if (examsQuery && cohort) {
    examsQuery = examsQuery.or(`cohort_id.eq.${cohort.id},cohort_id.is.null`);
  }

  let surveysQuery = course
    ? supabase.from('surveys').select('*').eq('course_id', course.id)
    : null;
  if (surveysQuery && cohort) {
    surveysQuery = surveysQuery.or(
      `cohort_id.eq.${cohort.id},cohort_id.is.null`
    );
  }

  const [
    { data: allProfiles },
    { data: enrollmentsData },
    { data: examsData },
    { data: attemptsData },
    { data: surveysData },
    { data: submissionsData },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('*')
      .order('full_name', { ascending: true })
      .returns<Profile[]>(),
    cohort
      ? supabase
          .from('enrollments')
          .select('*')
          .eq('cohort_id', cohort.id)
          .returns<Enrollment[]>()
      : supabase.from('enrollments').select('*').returns<Enrollment[]>(),
    examsQuery
      ? examsQuery.order('created_at', { ascending: true }).returns<Exam[]>()
      : Promise.resolve({ data: [] as Exam[] }),
    supabase
      .from('exam_attempts')
      .select('*')
      .order('submitted_at', { ascending: false })
      .returns<ExamAttempt[]>(),
    surveysQuery
      ? surveysQuery
          .order('created_at', { ascending: true })
          .returns<Survey[]>()
      : Promise.resolve({ data: [] as Survey[] }),
    supabase.from('survey_submissions').select('survey_id, user_id'),
  ]);

  const enrollments = enrollmentsData ?? [];
  const enrolledStudentIds = new Set(enrollments.map((e) => e.user_id));

  const students = (allProfiles ?? []).filter(
    (p) =>
      p.role === 'alumno' &&
      (!cohort || enrolledStudentIds.has(p.id))
  );
  const teachers = (allProfiles ?? []).filter((p) => p.role === 'profesor');

  const surveys = surveysData ?? [];
  const surveyIds = surveys.map((s) => s.id);

  const [{ data: questionsData }, { data: responsesData }] = await Promise.all([
    surveyIds.length > 0
      ? supabase
          .from('survey_questions')
          .select('*')
          .in('survey_id', surveyIds)
          .order('order_index', { ascending: true })
          .returns<SurveyQuestion[]>()
      : Promise.resolve({ data: [] as SurveyQuestion[] }),
    surveyIds.length > 0
      ? supabase
          .from('survey_responses')
          .select('*, profiles:respondent_id(id, full_name, email, role)')
          .in('survey_id', surveyIds)
          .order('submitted_at', { ascending: false })
          .returns<SurveyResponse[]>()
      : Promise.resolve({ data: [] as SurveyResponse[] }),
  ]);

  return (
    <ReportsCenter
      course={course}
      cohort={cohort}
      students={students}
      teachers={teachers}
      enrollments={enrollments}
      exams={examsData ?? []}
      attempts={attemptsData ?? []}
      surveys={surveys}
      surveyQuestions={questionsData ?? []}
      surveySubmissions={
        (submissionsData ?? []) as { survey_id: string; user_id: string }[]
      }
      surveyResponses={responsesData ?? []}
    />
  );
}

export default function InformesPage() {
  return (
    <Suspense fallback={<CampusPageFallback />}>
      <InformesContent />
    </Suspense>
  );
}
