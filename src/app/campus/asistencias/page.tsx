import { Suspense } from 'react';
import { AttendanceManager } from '@/components/AttendanceManager';
import { CampusPageFallback } from '@/components/CampusPageFallback';
import { getCampusContext } from '@/lib/campus-data';
import type {
  AttendanceSubmission,
  Enrollment,
  Profile,
} from '@/types/database';

async function AsistenciasContent() {
  const { supabase, profile, course, cohort } = await getCampusContext();

  let students: Profile[] = [];
  let teachers: Profile[] = [];
  let enrollments: Enrollment[] = [];
  let submissions: AttendanceSubmission[] = [];
  let assignedTeacherName = '';

  if (profile.role === 'coordinacion') {
    const [{ data: allProfiles }, { data: enrollmentsData }, { data: subsData }] =
      await Promise.all([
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
        cohort
          ? supabase
              .from('attendance_submissions')
              .select('*')
              .eq('cohort_id', cohort.id)
              .returns<AttendanceSubmission[]>()
          : supabase
              .from('attendance_submissions')
              .select('*')
              .returns<AttendanceSubmission[]>(),
      ]);

    enrollments = enrollmentsData ?? [];
    submissions = subsData ?? [];
    const enrolledIds = new Set(enrollments.map((e) => e.user_id));

    students = (allProfiles ?? []).filter(
      (p) => p.role === 'alumno' && (!cohort || enrolledIds.has(p.id))
    );
    teachers = (allProfiles ?? []).filter((p) => p.role === 'profesor');
  } else if (profile.role === 'profesor') {
    const { data: assignedStudents } = await supabase
      .from('profiles')
      .select('*')
      .eq('role', 'alumno')
      .eq('assigned_teacher_id', profile.id)
      .order('full_name', { ascending: true })
      .returns<Profile[]>();

    students = assignedStudents ?? [];
    teachers = [profile];

    const studentIds = students.map((s) => s.id);
    if (studentIds.length > 0) {
      const [{ data: enrollmentsData }, { data: subsData }] = await Promise.all([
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
        cohort
          ? supabase
              .from('attendance_submissions')
              .select('*')
              .eq('cohort_id', cohort.id)
              .in('student_id', studentIds)
              .returns<AttendanceSubmission[]>()
          : supabase
              .from('attendance_submissions')
              .select('*')
              .in('student_id', studentIds)
              .returns<AttendanceSubmission[]>(),
      ]);
      enrollments = enrollmentsData ?? [];
      submissions = subsData ?? [];
    }
  } else {
    students = [profile];
    const [{ data: myEnrollments }, { data: mySubs }, teacherRes] =
      await Promise.all([
        cohort
          ? supabase
              .from('enrollments')
              .select('*')
              .eq('cohort_id', cohort.id)
              .eq('user_id', profile.id)
              .returns<Enrollment[]>()
          : supabase
              .from('enrollments')
              .select('*')
              .eq('user_id', profile.id)
              .returns<Enrollment[]>(),
        cohort
          ? supabase
              .from('attendance_submissions')
              .select('*')
              .eq('cohort_id', cohort.id)
              .eq('student_id', profile.id)
              .returns<AttendanceSubmission[]>()
          : supabase
              .from('attendance_submissions')
              .select('*')
              .eq('student_id', profile.id)
              .returns<AttendanceSubmission[]>(),
        profile.assigned_teacher_id
          ? supabase
              .from('profiles')
              .select('full_name')
              .eq('id', profile.assigned_teacher_id)
              .single<{ full_name: string }>()
          : Promise.resolve({ data: null }),
      ]);
    enrollments = myEnrollments ?? [];
    submissions = mySubs ?? [];
    assignedTeacherName = teacherRes.data?.full_name ?? '';
  }

  return (
    <AttendanceManager
      profile={profile}
      course={course}
      cohort={cohort}
      students={students}
      teachers={teachers}
      initialEnrollments={enrollments}
      initialSubmissions={submissions}
      assignedTeacherName={assignedTeacherName}
    />
  );
}

export default function AsistenciasPage() {
  return (
    <Suspense fallback={<CampusPageFallback />}>
      <AsistenciasContent />
    </Suspense>
  );
}
