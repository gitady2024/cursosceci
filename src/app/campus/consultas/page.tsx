import { Suspense } from 'react';
import { CampusPageFallback } from '@/components/CampusPageFallback';
import { ConsultationCenter } from '@/components/ConsultationCenter';
import { getCampusContext } from '@/lib/campus-data';
import type {
  Consultation,
  ConsultationMessage,
  Profile,
} from '@/types/database';

async function ConsultasContent() {
  const { supabase, profile, course, cohort } = await getCampusContext();

  let consQuery = course
    ? supabase
        .from('consultations')
        .select(
          '*, student:student_id(id, full_name, email), teacher:teacher_id(id, full_name, email)'
        )
        .eq('course_id', course.id)
    : null;

  if (consQuery && cohort) {
    consQuery = consQuery.or(`cohort_id.eq.${cohort.id},cohort_id.is.null`);
  }

  const [{ data: consultationsData }, teacherRes, teachersListRes] =
    await Promise.all([
      consQuery
        ? consQuery
            .order('updated_at', { ascending: false })
            .returns<Consultation[]>()
        : Promise.resolve({ data: [] as Consultation[] }),
      profile.role === 'alumno' && profile.assigned_teacher_id
        ? supabase
            .from('profiles')
            .select('id, full_name, email')
            .eq('id', profile.assigned_teacher_id)
            .single<Pick<Profile, 'id' | 'full_name' | 'email'>>()
        : Promise.resolve({ data: null }),
      profile.role === 'coordinacion'
        ? supabase
            .from('profiles')
            .select('id, full_name, email')
            .eq('role', 'profesor')
            .order('full_name', { ascending: true })
            .returns<Pick<Profile, 'id' | 'full_name' | 'email'>[]>()
        : Promise.resolve({
            data: [] as Pick<Profile, 'id' | 'full_name' | 'email'>[],
          }),
    ]);

  const consultations = consultationsData ?? [];
  const consultationIds = consultations.map((c) => c.id);

  const { data: messagesData } =
    consultationIds.length > 0
      ? await supabase
          .from('consultation_messages')
          .select('*, sender:sender_id(id, full_name, role)')
          .in('consultation_id', consultationIds)
          .order('created_at', { ascending: true })
          .returns<ConsultationMessage[]>()
      : { data: [] as ConsultationMessage[] };

  return (
    <ConsultationCenter
      profile={profile}
      course={course}
      cohort={cohort}
      assignedTeacher={teacherRes.data ?? null}
      teachers={teachersListRes.data ?? []}
      initialConsultations={consultations}
      initialMessages={messagesData ?? []}
    />
  );
}

export default function ConsultasPage() {
  return (
    <Suspense fallback={<CampusPageFallback />}>
      <ConsultasContent />
    </Suspense>
  );
}
