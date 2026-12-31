import { Suspense } from 'react';
import { CampusPageFallback } from '@/components/CampusPageFallback';
import { SurveyCenter } from '@/components/SurveyCenter';
import { getCampusContext } from '@/lib/campus-data';
import type {
  Survey,
  SurveyQuestion,
  SurveyResponse,
} from '@/types/database';

async function EncuestasContent() {
  const { supabase, profile, course, cohort } = await getCampusContext();

  let surveyQuery = course
    ? supabase.from('surveys').select('*').eq('course_id', course.id)
    : null;
  if (surveyQuery && cohort) {
    surveyQuery = surveyQuery.or(`cohort_id.eq.${cohort.id},cohort_id.is.null`);
  }
  if (surveyQuery && profile.role !== 'coordinacion') {
    surveyQuery = surveyQuery
      .eq('is_published', true)
      .in('target_role', [profile.role, 'all']);
  }

  const { data: surveys } = surveyQuery
    ? await surveyQuery
        .order('created_at', { ascending: false })
        .returns<Survey[]>()
    : { data: [] as Survey[] };

  const surveyIds = (surveys ?? []).map((s) => s.id);

  const [{ data: questions }, { data: submissions }, { data: responses }] =
    await Promise.all([
      surveyIds.length > 0
        ? supabase
            .from('survey_questions')
            .select('*')
            .in('survey_id', surveyIds)
            .order('order_index', { ascending: true })
            .returns<SurveyQuestion[]>()
        : Promise.resolve({ data: [] as SurveyQuestion[] }),
      supabase
        .from('survey_submissions')
        .select('survey_id')
        .eq('user_id', profile.id),
      profile.role === 'coordinacion' && surveyIds.length > 0
        ? supabase
            .from('survey_responses')
            .select('*, profiles:respondent_id(id, full_name, email, role)')
            .in('survey_id', surveyIds)
            .order('submitted_at', { ascending: false })
            .returns<SurveyResponse[]>()
        : Promise.resolve({ data: [] as SurveyResponse[] }),
    ]);

  const submittedIds = (submissions ?? []).map(
    (s: { survey_id: string }) => s.survey_id
  );

  return (
    <SurveyCenter
      profile={profile}
      course={course}
      cohortId={cohort?.id ?? null}
      initialSurveys={surveys ?? []}
      initialQuestions={questions ?? []}
      initialSubmittedIds={submittedIds}
      initialResponses={responses ?? []}
    />
  );
}

export default function EncuestasPage() {
  return (
    <Suspense fallback={<CampusPageFallback />}>
      <EncuestasContent />
    </Suspense>
  );
}
