import { Suspense } from 'react';
import { CampusPageFallback } from '@/components/CampusPageFallback';
import { PeopleManager } from '@/components/PeopleManager';
import { getCampusContext } from '@/lib/campus-data';
import { getStudentCertificateStatus } from '@/lib/student-certificate';
import type {
  CohortTeacher,
  Enrollment,
  ExamAttempt,
  Profile,
} from '@/types/database';

async function PersonasContent() {
  const { supabase, profile, course, cohort } = await getCampusContext();

  let initialPeople: Profile[] = [];
  let attempts: ExamAttempt[] = [];
  let enrollments: Enrollment[] = [];
  let cohortTeachers: CohortTeacher[] = [];
  let surveyCompletedStudentIds: string[] = [];
  let certificateIssues: Array<{
    student_id: string;
    drive_file_url: string | null;
    email_sent: boolean;
    issued_at: string;
    student_downloaded_at: string | null;
    verification_code?: string | null;
  }> = [];
  let studentCertificate: {
    issuedAt: string;
    studentDownloadedAt: string | null;
  } | null = null;

  if (profile.role === 'coordinacion') {
    const [
      { data: peopleData },
      { data: attemptsData },
      { data: enrollmentsData },
      { data: ctData },
      { data: surveysData },
      { data: certData },
    ] = await Promise.all([
      supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })
        .returns<Profile[]>(),
      supabase
        .from('exam_attempts')
        .select(
          'id, exam_id, student_id, score, max_score, percentage, passed, submitted_at'
        )
        .returns<ExamAttempt[]>(),
      cohort
        ? supabase
            .from('enrollments')
            .select('*')
            .eq('cohort_id', cohort.id)
            .returns<Enrollment[]>()
        : supabase
            .from('enrollments')
            .select('*')
            .returns<Enrollment[]>(),
      cohort
        ? supabase
            .from('cohort_teachers')
            .select('*')
            .eq('cohort_id', cohort.id)
            .returns<CohortTeacher[]>()
        : Promise.resolve({ data: [] as CohortTeacher[] }),
      course
        ? supabase
            .from('surveys')
            .select('id')
            .eq('course_id', course.id)
            .returns<Array<{ id: string }>>()
        : Promise.resolve({ data: [] as Array<{ id: string }> }),
      cohort
        ? supabase
            .from('certificate_issues')
            .select(
              'student_id, drive_file_url, email_sent, issued_at, student_downloaded_at, verification_code'
            )
            .eq('cohort_id', cohort.id)
            .returns<
              Array<{
                student_id: string;
                drive_file_url: string | null;
                email_sent: boolean;
                issued_at: string;
                student_downloaded_at: string | null;
                verification_code?: string | null;
              }>
            >()
        : Promise.resolve({
            data: [] as Array<{
              student_id: string;
              drive_file_url: string | null;
              email_sent: boolean;
              issued_at: string;
              student_downloaded_at: string | null;
              verification_code?: string | null;
            }>,
          }),
    ]);

    certificateIssues = certData ?? [];

    const surveyIds = (surveysData ?? []).map((s) => s.id);
    if (surveyIds.length > 0) {
      const { data: subsData } = await supabase
        .from('survey_submissions')
        .select('user_id')
        .in('survey_id', surveyIds)
        .returns<Array<{ user_id: string }>>();
      surveyCompletedStudentIds = Array.from(
        new Set((subsData ?? []).map((s) => s.user_id))
      );
    }

    enrollments = enrollmentsData ?? [];
    cohortTeachers = ctData ?? [];
    const enrolledIds = cohort
      ? new Set(enrollments.map((e) => e.user_id))
      : null;

    initialPeople = (peopleData ?? []).filter((p) => {
      if (p.role === 'coordinacion' || p.role === 'profesor') return true;
      return enrolledIds ? enrolledIds.has(p.id) : true;
    });
    attempts = attemptsData ?? [];
  } else if (profile.role === 'profesor') {
    const { data: assignedStudents } = await supabase
      .from('profiles')
      .select('*')
      .eq('role', 'alumno')
      .eq('assigned_teacher_id', profile.id)
      .order('created_at', { ascending: false })
      .returns<Profile[]>();

    initialPeople = assignedStudents ?? [];
    const studentIds = initialPeople.map((s) => s.id);

    if (studentIds.length > 0) {
      const [{ data: attemptsData }, { data: enrollmentsData }] = await Promise.all([
        supabase
          .from('exam_attempts')
          .select('*')
          .in('student_id', studentIds)
          .returns<ExamAttempt[]>(),
        cohort
          ? supabase
              .from('enrollments')
              .select('*')
              .eq('cohort_id', cohort.id)
              .in('user_id', studentIds)
              .returns<Enrollment[]>()
          : supabase
              .from('enrollments')
              .select('*')
              .in('user_id', studentIds)
              .returns<Enrollment[]>(),
      ]);
      attempts = attemptsData ?? [];
      enrollments = enrollmentsData ?? [];
    }
  } else if (profile.role === 'alumno') {
    const [{ data: teacher }, certRes] = await Promise.all([
      profile.assigned_teacher_id
        ? supabase
            .from('profiles')
            .select('id, full_name, email, role, avatar_url, created_at')
            .eq('id', profile.assigned_teacher_id)
            .eq('role', 'profesor')
            .returns<Profile[]>()
        : Promise.resolve({ data: [] as Profile[] }),
      cohort?.id && course?.id
        ? getStudentCertificateStatus(
            supabase,
            cohort.id,
            course.id,
            profile.id
          )
        : Promise.resolve(null),
    ]);
    initialPeople = teacher ?? [];
    if (certRes) {
      studentCertificate = {
        issuedAt: new Date().toISOString(),
        studentDownloadedAt: certRes.downloadedAt,
      };
    }
  }

  return (
    <PeopleManager
      profile={profile}
      course={course}
      cohortId={cohort?.id ?? null}
      cohortName={cohort?.name ?? null}
      initialMaxStudentsPerTeacher={cohort?.max_students_per_teacher ?? null}
      initialCohortTeachers={cohortTeachers}
      initialPeople={initialPeople}
      initialEnrollments={enrollments}
      attempts={attempts}
      surveyCompletedStudentIds={surveyCompletedStudentIds}
      certificateIssues={certificateIssues}
      studentCertificate={studentCertificate}
    />
  );
}

export default function PersonasPage() {
  return (
    <Suspense fallback={<CampusPageFallback />}>
      <PersonasContent />
    </Suspense>
  );
}
