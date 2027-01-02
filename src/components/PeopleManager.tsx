'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  generateSecurePassword,
  PASSWORD_RULE_TEXT,
  validatePassword,
} from '@/lib/password';
import type {
  CohortTeacher,
  Course,
  Enrollment,
  ExamAttempt,
  Profile,
  TeacherScheduleSlot,
} from '@/types/database';
import { TeacherInvitesPanel } from './TeacherInvitesPanel';
import { ExcelImportModal } from './ExcelImportModal';
import { CertificatesModal } from './CertificatesModal';
import { StudentCertificateCard } from './StudentCertificateCard';
import {
  AdminPasswordModal,
  type AdminPasswordTarget,
} from './AdminPasswordModal';
import {
  AlertTriangle,
  Award,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileSpreadsheet,
  GraduationCap,
  KeyRound,
  Loader2,
  Plus,
  Power,
  Search,
  Shield,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';

const TEACHER_DAYS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

const TEACHER_SCHEDULES = [
  '10:00 a 12:00 hs.',
  '14:00 a 16:00 hs.',
  '18:00 a 20:00 hs.',
] as const;

const STUDENTS_PAGE_SIZE = 50;

export function PeopleManager({
  profile,
  course,
  cohortId = null,
  cohortName = null,
  initialMaxStudentsPerTeacher = null,
  initialCohortTeachers = [],
  initialPeople,
  initialEnrollments = [],
  attempts,
  surveyCompletedStudentIds = [],
  certificateIssues = [],
  studentCertificate = null,
}: {
  profile: Profile;
  course: Course | null;
  cohortId?: string | null;
  cohortName?: string | null;
  initialMaxStudentsPerTeacher?: number | null;
  initialCohortTeachers?: CohortTeacher[];
  initialPeople: Profile[];
  initialEnrollments?: Enrollment[];
  attempts: ExamAttempt[];
  surveyCompletedStudentIds?: string[];
  certificateIssues?: Array<{
    student_id: string;
    drive_file_url: string | null;
    email_sent: boolean;
    issued_at: string;
    student_downloaded_at?: string | null;
    verification_code?: string | null;
  }>;
  studentCertificate?: {
    issuedAt: string;
    studentDownloadedAt: string | null;
  } | null;
}) {
  const router = useRouter();
  const surveyCompletedSet = new Set(surveyCompletedStudentIds);
  const certificateByStudentId = new Map(
    certificateIssues.map((c) => [c.student_id, c])
  );
  const isTeacher = profile.role === 'profesor';
  const isStudent = profile.role === 'alumno';

  const [people, setPeople] = useState<Profile[]>(initialPeople);
  const [enrollments, setEnrollments] =
    useState<Enrollment[]>(initialEnrollments);
  const [cohortTeachers, setCohortTeachers] = useState<CohortTeacher[]>(
    initialCohortTeachers
  );
  const [cohortMaxStudents, setCohortMaxStudents] = useState<number | null>(
    initialMaxStudentsPerTeacher
  );
  const [cohortCapInput, setCohortCapInput] = useState<string>(
    initialMaxStudentsPerTeacher ? String(initialMaxStudentsPerTeacher) : ''
  );
  const [savingCohortCap, setSavingCohortCap] = useState(false);
  const [togglingTeacherId, setTogglingTeacherId] = useState<string | null>(
    null
  );
  const [teacherCapInputs, setTeacherCapInputs] = useState<
    Record<string, string>
  >(() => {
    const map: Record<string, string> = {};
    for (const ct of initialCohortTeachers) {
      if (ct.max_students) map[ct.teacher_id] = String(ct.max_students);
    }
    return map;
  });
  const [importRole, setImportRole] = useState<'profesor' | 'alumno' | null>(
    null
  );
  const [showCertificates, setShowCertificates] = useState(false);
  const [passwordTarget, setPasswordTarget] =
    useState<AdminPasswordTarget | null>(null);
  const [autoAssigning, setAutoAssigning] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [bulkTeacherId, setBulkTeacherId] = useState<string>('');
  const [bulkReassigning, setBulkReassigning] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [showInvites, setShowInvites] = useState(false);
  const [coordTab, setCoordTab] = useState<
    'coordinacion' | 'profesores' | 'alumnos'
  >('profesores');
  const [showAddTeacher, setShowAddTeacher] = useState(false);
  const [fullName, setFullName] = useState('');
  const [dni, setDni] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [scheduleSlots, setScheduleSlots] = useState<TeacherScheduleSlot[]>([
    { day: 'Lunes', schedule: '10:00 a 12:00 hs.' },
  ]);
  const [saving, setSaving] = useState(false);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [roleUpdatingId, setRoleUpdatingId] = useState<string | null>(null);
  const [studentSearch, setStudentSearch] = useState('');
  const [teacherFilter, setTeacherFilter] = useState('all');
  const [studentPage, setStudentPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const coordinators = people.filter((p) => p.role === 'coordinacion');
  const teachers = people.filter((p) => p.role === 'profesor');
  const students = people.filter((p) => p.role === 'alumno');

  const normalizedSearch = studentSearch.trim().toLowerCase();
  const filteredStudents = students.filter((s) => {
    if (teacherFilter === 'unassigned' && s.assigned_teacher_id) {
      return false;
    }
    if (
      teacherFilter !== 'all' &&
      teacherFilter !== 'unassigned' &&
      s.assigned_teacher_id !== teacherFilter
    ) {
      return false;
    }
    if (!normalizedSearch) return true;
    const haystack = [s.full_name, s.email, s.dni ?? '']
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedSearch);
  });

  const totalStudentPages = Math.max(
    1,
    Math.ceil(filteredStudents.length / STUDENTS_PAGE_SIZE)
  );
  const safeStudentPage = Math.min(studentPage, totalStudentPages);
  const studentStartIndex = (safeStudentPage - 1) * STUDENTS_PAGE_SIZE;
  const paginatedStudents = filteredStudents.slice(
    studentStartIndex,
    studentStartIndex + STUDENTS_PAGE_SIZE
  );
  const showingFrom =
    filteredStudents.length === 0 ? 0 : studentStartIndex + 1;
  const showingTo = studentStartIndex + paginatedStudents.length;

  async function handleCreateTeacher(e: React.FormEvent) {
    e.preventDefault();
    const pwdError = validatePassword(password);
    if (pwdError) {
      setError(pwdError);
      return;
    }
    setSaving(true);
    setError(null);

    try {
      const res = await fetch('/api/admin/create-teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          dni: dni.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          teachingSchedule: scheduleSlots,
          courseId: course?.id,
          cohortId,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'No se pudo crear el profesor.');
        setSaving(false);
        return;
      }

      setPeople((prev) => [
        {
          ...data.user,
          avatar_url: null,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      setFullName('');
      setDni('');
      setEmail('');
      setPhone('');
      setPassword('');
      setScheduleSlots([{ day: 'Lunes', schedule: '10:00 a 12:00 hs.' }]);
      setShowAddTeacher(false);
    } catch {
      setError('Error de red al crear profesor.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAssignTeacher(studentId: string, teacherId: string) {
    setAssigningId(studentId);
    const nextTeacherId = teacherId || null;
    const supabase = createClient();
    const { error: updateErr } = await supabase
      .from('profiles')
      .update({ assigned_teacher_id: nextTeacherId })
      .eq('id', studentId);

    if (!updateErr) {
      if (cohortId) {
        await supabase
          .from('enrollments')
          .update({ assigned_teacher_id: nextTeacherId })
          .eq('cohort_id', cohortId)
          .eq('user_id', studentId);
      }
      setPeople((prev) =>
        prev.map((p) =>
          p.id === studentId ? { ...p, assigned_teacher_id: nextTeacherId } : p
        )
      );
      setEnrollments((prev) =>
        prev.map((e) =>
          e.user_id === studentId
            ? { ...e, assigned_teacher_id: nextTeacherId }
            : e
        )
      );
    }
    setAssigningId(null);
  }

  async function handleSaveCohortCap() {
    if (!cohortId) return;
    setSavingCohortCap(true);
    setError(null);
    setActionMessage(null);

    const parsed = cohortCapInput.trim()
      ? Math.floor(Number(cohortCapInput.trim()))
      : null;

    try {
      const res = await fetch('/api/admin/cohort-teachers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_cohort_cap',
          cohortId,
          maxStudentsPerTeacher: parsed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'No se pudo guardar el cupo de la cohorte.');
      } else {
        setCohortMaxStudents(data.maxStudentsPerTeacher ?? null);
        const assigned = data.autoAssigned?.assignedCount ?? 0;
        const baseMsg = data.maxStudentsPerTeacher
          ? `Cupo máximo por profesor actualizado a ${data.maxStudentsPerTeacher} alumnos.`
          : 'Se quitó el tope máximo de alumnos por profesor en esta cohorte.';
        setActionMessage(
          assigned > 0
            ? `${baseMsg} Se asignaron automáticamente ${assigned} alumnos pendientes.`
            : baseMsg
        );
        if (assigned > 0) router.refresh();
      }
    } catch {
      setError('Error de red al guardar cupo.');
    } finally {
      setSavingCohortCap(false);
    }
  }

  async function handleToggleCohortTeacher(
    teacherId: string,
    nextActive: boolean
  ) {
    if (!cohortId) return;
    setTogglingTeacherId(teacherId);
    setError(null);
    setActionMessage(null);

    try {
      const res = await fetch('/api/admin/cohort-teachers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_teacher',
          cohortId,
          teacherId,
          isActive: nextActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'No se pudo actualizar el estado del profesor.');
      } else if (data.record) {
        setCohortTeachers((prev) => {
          const exists = prev.some((c) => c.teacher_id === teacherId);
          return exists
            ? prev.map((c) => (c.teacher_id === teacherId ? data.record : c))
            : [...prev, data.record];
        });
        const assigned = data.autoAssigned?.assignedCount ?? 0;
        if (assigned > 0) {
          setActionMessage(
            `Profesor activado. Se asignaron automáticamente ${assigned} alumnos pendientes.`
          );
          router.refresh();
        }
      }
    } catch {
      setError('Error de red al actualizar profesor.');
    } finally {
      setTogglingTeacherId(null);
    }
  }

  async function handleToggleAllCohortTeachers(nextActive: boolean) {
    if (!cohortId || teachers.length === 0) return;
    setSavingCohortCap(true);
    setError(null);
    setActionMessage(null);
    try {
      const res = await fetch('/api/admin/cohort-teachers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'activate_many',
          cohortId,
          teacherIds: teachers.map((t) => t.id),
          isActive: nextActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'No se pudieron actualizar los profesores.');
      } else {
        setCohortTeachers(data.records ?? []);
        setActionMessage(
          nextActive
            ? 'Todos los profesores fueron activados en esta cohorte.'
            : 'Todos los profesores fueron desactivados en esta cohorte.'
        );
      }
    } catch {
      setError('Error de red al actualizar profesores.');
    } finally {
      setSavingCohortCap(false);
    }
  }

  async function handleSaveTeacherCap(teacherId: string) {
    if (!cohortId) return;
    setTogglingTeacherId(teacherId);
    setError(null);
    const raw = (teacherCapInputs[teacherId] ?? '').trim();
    const parsed = raw ? Math.floor(Number(raw)) : null;

    try {
      const res = await fetch('/api/admin/cohort-teachers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_teacher_cap',
          cohortId,
          teacherId,
          maxStudents: parsed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'No se pudo guardar el cupo individual.');
      } else if (data.record) {
        setCohortTeachers((prev) => {
          const exists = prev.some((c) => c.teacher_id === teacherId);
          return exists
            ? prev.map((c) => (c.teacher_id === teacherId ? data.record : c))
            : [...prev, data.record];
        });
        const assigned = data.autoAssigned?.assignedCount ?? 0;
        setActionMessage(
          assigned > 0
            ? `Cupo individual actualizado. Se asignaron automáticamente ${assigned} alumnos pendientes.`
            : 'Cupo individual actualizado.'
        );
        if (assigned > 0) router.refresh();
      }
    } catch {
      setError('Error de red al guardar cupo individual.');
    } finally {
      setTogglingTeacherId(null);
    }
  }

  async function handleAutoAssignPending() {
    if (!cohortId) return;
    setAutoAssigning(true);
    setError(null);
    setActionMessage(null);

    try {
      const res = await fetch('/api/admin/auto-assign-teachers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cohortId, mode: 'unassigned_only' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'No se pudo ejecutar la asignación automática.');
      } else {
        setActionMessage(
          data.remainingUnassigned > 0
            ? `Se asignaron ${data.assignedCount} alumnos. Quedaron ${data.remainingUnassigned} sin asignar porque los profesores activos alcanzaron su cupo máximo.`
            : `Se asignaron ${data.assignedCount} alumnos pendientes de forma equilibrada.`
        );
        router.refresh();
      }
    } catch {
      setError('Error de red en la asignación automática.');
    } finally {
      setAutoAssigning(false);
    }
  }

  function toggleStudentSelection(studentId: string) {
    setSelectedStudentIds((prev) =>
      prev.includes(studentId)
        ? prev.filter((id) => id !== studentId)
        : [...prev, studentId]
    );
  }

  async function handleBulkReassign() {
    if (selectedStudentIds.length === 0) return;
    setBulkReassigning(true);
    setError(null);
    setActionMessage(null);

    try {
      const res = await fetch('/api/admin/reassign-students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cohortId,
          studentIds: selectedStudentIds,
          teacherId: bulkTeacherId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'No se pudieron reasignar los alumnos.');
      } else {
        const nextTid = bulkTeacherId || null;
        const selectedSet = new Set(selectedStudentIds);
        setPeople((prev) =>
          prev.map((p) =>
            selectedSet.has(p.id) ? { ...p, assigned_teacher_id: nextTid } : p
          )
        );
        setEnrollments((prev) =>
          prev.map((e) =>
            selectedSet.has(e.user_id)
              ? { ...e, assigned_teacher_id: nextTid }
              : e
          )
        );
        const teacherName = nextTid
          ? teachers.find((t) => t.id === nextTid)?.full_name ?? 'el profesor'
          : 'Sin profesor asignado';
        setActionMessage(
          `Se reasignaron ${selectedStudentIds.length} alumnos a ${
            nextTid ? `Prof. ${teacherName}` : teacherName
          }.`
        );
        setSelectedStudentIds([]);
      }
    } catch {
      setError('Error de red al reasignar alumnos.');
    } finally {
      setBulkReassigning(false);
    }
  }

  async function handleUpdateRole(
    person: Profile,
    nextRole: 'coordinacion' | 'profesor' | 'alumno'
  ) {
    if (person.id === profile.id && nextRole !== 'coordinacion') {
      return;
    }
    if (person.role === 'alumno' && nextRole === 'coordinacion') {
      return;
    }

    const confirmMsg =
      nextRole === 'coordinacion'
        ? `¿Promover a ${person.full_name} a Coordinación? Tendrá acceso administrativo total al campus.`
        : `¿Quitar el rol de Coordinación a ${person.full_name}? Pasará a ser Profesor/a.`;

    if (!window.confirm(confirmMsg)) {
      return;
    }

    setRoleUpdatingId(person.id);
    const supabase = createClient();
    const { error: updateErr } = await supabase
      .from('profiles')
      .update({ role: nextRole })
      .eq('id', person.id);

    if (!updateErr) {
      setPeople((prev) =>
        prev.map((p) => (p.id === person.id ? { ...p, role: nextRole } : p))
      );
    }
    setRoleUpdatingId(null);
  }

  async function handleRemoveTeacher(teacher: Profile) {
    const assignedCount = students.filter(
      (s) => s.assigned_teacher_id === teacher.id
    ).length;

    const confirmMsg =
      `¿Dar de baja a ${teacher.full_name} como profesor?` +
      (assignedCount > 0
        ? ` Se desafectarán ${assignedCount} alumno(s) que tenía asignados (quedarán sin profesor).`
        : '') +
      ' Pasará al rol de Alumno y perderá el acceso docente.';

    if (!window.confirm(confirmMsg)) {
      return;
    }

    setRoleUpdatingId(teacher.id);
    const supabase = createClient();

    await Promise.all([
      supabase
        .from('profiles')
        .update({ assigned_teacher_id: null })
        .eq('assigned_teacher_id', teacher.id),
      supabase
        .from('enrollments')
        .update({ assigned_teacher_id: null })
        .eq('assigned_teacher_id', teacher.id),
      supabase
        .from('enrollments')
        .delete()
        .eq('user_id', teacher.id)
        .eq('role', 'profesor'),
    ]);

    const { error: roleErr } = await supabase
      .from('profiles')
      .update({ role: 'alumno', teaching_schedule: null })
      .eq('id', teacher.id);

    if (!roleErr) {
      setPeople((prev) =>
        prev.map((p) => {
          if (p.id === teacher.id) {
            return { ...p, role: 'alumno', teaching_schedule: null };
          }
          if (p.assigned_teacher_id === teacher.id) {
            return { ...p, assigned_teacher_id: null };
          }
          return p;
        })
      );
      setEnrollments((prev) =>
        prev
          .filter((e) => !(e.user_id === teacher.id && e.role === 'profesor'))
          .map((e) =>
            e.assigned_teacher_id === teacher.id
              ? { ...e, assigned_teacher_id: null }
              : e
          )
      );
    }

    setRoleUpdatingId(null);
  }

  async function handleToggleAttendance(
    studentId: string,
    field: 'class_1_attended' | 'class_2_attended'
  ) {
    const enrollment = enrollments.find((e) => e.user_id === studentId);
    if (!enrollment) return;

    const nextValue = !Boolean(enrollment[field]);
    const supabase = createClient();
    const { error: updateErr } = await supabase
      .from('enrollments')
      .update({ [field]: nextValue })
      .eq('id', enrollment.id);

    if (!updateErr) {
      setEnrollments((prev) =>
        prev.map((e) =>
          e.id === enrollment.id ? { ...e, [field]: nextValue } : e
        )
      );
    }
  }

  // Vista exclusiva para Alumnos: solo ve a su profesor asignado
  if (isStudent) {
    const assignedTeacher = teachers[0] ?? null;

    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Usuarios</h1>
          <p className="text-sm text-slate-600 mt-1">
            Tu profesor/a asignado/a en {course?.title ?? 'el curso'}.
          </p>
        </div>

        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-indigo-600" />
              Profesor/a asignado/a
            </h2>
          </div>

          {assignedTeacher ? (
            <div className="px-6 py-4 flex items-center justify-between gap-4">
              <div>
                <p className="font-medium text-sm text-slate-900">
                  {assignedTeacher.full_name}
                </p>
                <p className="text-xs text-slate-500">
                  {assignedTeacher.email}
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                Profesor/a
              </span>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">
              Todavía no tenés un profesor/a asignado/a.
            </div>
          )}
        </section>

        {studentCertificate && cohortId && (
          <StudentCertificateCard
            cohortId={cohortId}
            studentName={profile.full_name}
            initialDownloadedAt={studentCertificate.studentDownloadedAt}
          />
        )}
      </div>
    );
  }

  // Vista para Profesor: solo sus alumnos asignados
  if (isTeacher) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Usuarios</h1>
          <p className="text-sm text-slate-600 mt-1">
            Alumnos asignados a tu comisión en {course?.title ?? 'el curso'}.
          </p>
        </div>

        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-600" />
              Mis alumnos asignados
            </h2>
            <span className="text-xs font-medium text-slate-500">
              {students.length} alumnos
            </span>
          </div>
          {students.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Todavía no tenés alumnos asignados.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {students.map((student) => {
                const studentAttempts = attempts.filter(
                  (a) => a.student_id === student.id
                );
                const bestScore =
                  studentAttempts.length > 0
                    ? Math.max(
                        ...studentAttempts.map((a) => Number(a.score_percent))
                      )
                    : null;

                return (
                  <div
                    key={student.id}
                    className="px-6 py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
                        <GraduationCap className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-medium text-sm text-slate-900">
                          {student.full_name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {student.email}
                          {student.dni ? ` · DNI ${student.dni}` : ''}
                          {student.phone ? ` · Tel ${student.phone}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {(() => {
                        const enr = enrollments.find(
                          (e) => e.user_id === student.id
                        );
                        if (!enr) return null;
                        return (
                          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
                            <label className="inline-flex items-center gap-1 text-xs text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(enr.class_1_attended)}
                                onChange={() =>
                                  handleToggleAttendance(
                                    student.id,
                                    'class_1_attended'
                                  )
                                }
                                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                              />
                              Clase 1
                            </label>
                            <label className="inline-flex items-center gap-1 text-xs text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(enr.class_2_attended)}
                                onChange={() =>
                                  handleToggleAttendance(
                                    student.id,
                                    'class_2_attended'
                                  )
                                }
                                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                              />
                              Clase 2
                            </label>
                          </div>
                        );
                      })()}

                      {bestScore !== null && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                          <Award className="w-3.5 h-3.5 text-amber-600" />
                          Mejor examen: {bestScore}%
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // Vista completa exclusiva para Coordinación
  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Usuarios</h1>
          <p className="text-sm text-slate-600 mt-1">
            Coordinación, Profesores y Alumnos inscriptos en{' '}
            {course?.title ?? 'el curso'}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => setShowInvites((s) => !s)}
            className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold px-4 py-2.5 text-sm cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
            Códigos para Profesores
          </button>

          <button
            type="button"
            onClick={() => setShowAddTeacher((s) => !s)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Dar de alta Profesor
          </button>
        </div>
      </div>

      {showInvites && (
        <TeacherInvitesPanel
          courseId={course?.id ?? null}
          cohortId={cohortId}
        />
      )}

      {error && !showAddTeacher && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
          >
            Ocultar
          </button>
        </div>
      )}

      {actionMessage && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs sm:text-sm text-emerald-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{actionMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
          >
            Ocultar
          </button>
        </div>
      )}

      {showAddTeacher && (
        <form
          onSubmit={handleCreateTeacher}
          className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
        >
          <h2 className="font-semibold text-slate-900">
            Crear cuenta de Profesor/a
          </h2>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nombre y Apellido <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ej: Laura Méndez"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                DNI <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={dni}
                onChange={(e) => setDni(e.target.value.replace(/\D/g, ''))}
                placeholder="Solo números (ej: 30123456)"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email <span className="text-red-500">*</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="profe@correo.com"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Teléfono <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                placeholder="Ej: 2644123456"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">
                  Contraseña inicial <span className="text-red-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setPassword(generateSecurePassword())}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  Autogenerar
                </button>
              </div>
              <input
                type="text"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Ej: Profe2027"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                {PASSWORD_RULE_TEXT}
              </p>
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-800">
                Días y horarios de clase <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={() =>
                  setScheduleSlots((prev) => [
                    ...prev,
                    { day: 'Miércoles', schedule: '14:00 a 16:00 hs.' },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar otro día/horario
              </button>
            </div>

            <div className="space-y-2">
              {scheduleSlots.map((slot, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-center"
                >
                  <select
                    value={slot.day}
                    onChange={(e) =>
                      setScheduleSlots((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, day: e.target.value } : s
                        )
                      )
                    }
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {TEACHER_DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>

                  <select
                    value={slot.schedule}
                    onChange={(e) =>
                      setScheduleSlots((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, schedule: e.target.value } : s
                        )
                      )
                    }
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {TEACHER_SCHEDULES.map((sch) => (
                      <option key={sch} value={sch}>
                        {sch}
                      </option>
                    ))}
                  </select>

                  {scheduleSlots.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setScheduleSlots((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      title="Quitar horario"
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddTeacher(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Crear cuenta
            </button>
          </div>
        </form>
      )}

      {/* Etiquetas separadas para Coordinación, Profesores y Alumnos */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setCoordTab('coordinacion')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
            coordTab === 'coordinacion'
              ? 'border-purple-600 bg-purple-50 text-purple-900'
              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
          }`}
        >
          <Shield className="w-4 h-4 text-purple-600" />
          Coordinación
          <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
            {coordinators.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setCoordTab('profesores')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
            coordTab === 'profesores'
              ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
          }`}
        >
          <UserCheck className="w-4 h-4 text-indigo-600" />
          Profesores
          <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
            {teachers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setCoordTab('alumnos')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
            coordTab === 'alumnos'
              ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
          }`}
        >
          <Users className="w-4 h-4 text-emerald-600" />
          Alumnos inscriptos
          <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
            {students.length}
          </span>
        </button>
      </div>

      {/* Coordinación */}
      {coordTab === 'coordinacion' && (
        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Shield className="w-5 h-5 text-purple-600" />
              Coordinación
            </h2>
            <span className="text-xs font-medium text-slate-500">
              {coordinators.length} integrantes
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {coordinators.map((person) => (
              <div
                key={person.id}
                className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-medium text-sm text-slate-900 truncate">
                    {person.full_name}
                  </p>
                  <p className="text-xs text-slate-500 break-all">{person.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800">
                    Coordinación
                  </span>
                  {person.id !== profile.id && (
                    <button
                      type="button"
                      disabled={roleUpdatingId === person.id}
                      onClick={() => handleUpdateRole(person, 'profesor')}
                      className="text-xs font-medium text-slate-600 hover:text-red-600 border border-slate-200 hover:border-red-200 rounded-lg px-2.5 py-1 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Quitar Coordinación
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Profesores */}
      {coordTab === 'profesores' && (() => {
        const cohortTeacherMap = new Map(
          cohortTeachers.map((ct) => [ct.teacher_id, ct])
        );
        const studentCountByTeacher = new Map<string, number>();
        for (const s of students) {
          if (s.assigned_teacher_id) {
            studentCountByTeacher.set(
              s.assigned_teacher_id,
              (studentCountByTeacher.get(s.assigned_teacher_id) ?? 0) + 1
            );
          }
        }
        const activeCount = teachers.filter(
          (t) => cohortTeacherMap.get(t.id)?.is_active
        ).length;

        return (
          <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-6 py-4 border-b border-slate-100 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-900 flex items-center gap-2">
                    <UserCheck className="w-5 h-5 text-indigo-600" />
                    Profesores
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {teachers.length} cargados ·{' '}
                    <strong className="text-indigo-700">
                      {activeCount} activos
                    </strong>{' '}
                    {cohortName ? `en ${cohortName}` : 'en la cohorte'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setImportRole('profesor')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Importar profesores (Excel)
                  </button>
                  {cohortId && teachers.length > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={savingCohortCap}
                        onClick={() => handleToggleAllCohortTeachers(true)}
                        className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Activar todos
                      </button>
                      <button
                        type="button"
                        disabled={savingCohortCap}
                        onClick={() => handleToggleAllCohortTeachers(false)}
                        className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Desactivar todos
                      </button>
                    </>
                  )}
                </div>
              </div>

              {cohortId && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
                  <div className="text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">
                      Máximo de alumnos por profesor ({cohortName ?? 'Cohorte'}):
                    </span>{' '}
                    <span>
                      {cohortMaxStudents
                        ? `${cohortMaxStudents} alumnos`
                        : 'Sin límite'}
                    </span>
                  </div>
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      value={cohortCapInput}
                      onChange={(e) => setCohortCapInput(e.target.value)}
                      placeholder="Ej: 25 (vacío = sin tope)"
                      className="flex-1 min-w-0 sm:w-44 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={savingCohortCap}
                      onClick={handleSaveCohortCap}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-900 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {savingCohortCap && (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      )}
                      Guardar cupo
                    </button>
                  </div>
                </div>
              )}
            </div>

            {teachers.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Todavía no hay profesores dados de alta.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {teachers.map((person) => {
                  const ct = cohortTeacherMap.get(person.id);
                  const isActiveInCohort = Boolean(ct?.is_active);
                  const assignedCount =
                    studentCountByTeacher.get(person.id) ?? 0;
                  const effectiveCap =
                    ct?.max_students ?? cohortMaxStudents ?? null;
                  const isFull =
                    effectiveCap !== null && assignedCount >= effectiveCap;

                  return (
                    <div
                      key={person.id}
                      className="px-6 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-sm text-slate-900 truncate">
                            {person.full_name}
                          </p>
                          {cohortId && (
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                                !isActiveInCohort
                                  ? 'bg-slate-100 text-slate-600'
                                  : isFull
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {!isActiveInCohort
                                ? 'Inactivo en cohorte'
                                : isFull
                                  ? 'Cupo completo'
                                  : 'Activo en cohorte'}
                            </span>
                          )}
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                            {effectiveCap !== null
                              ? `${assignedCount} / ${effectiveCap} alumnos`
                              : `${assignedCount} alumnos`}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 break-words mt-0.5">
                          {person.email}
                          {person.dni ? ` · DNI ${person.dni}` : ''}
                          {person.phone ? ` · Tel ${person.phone}` : ''}
                        </p>
                        {person.teaching_schedule &&
                          person.teaching_schedule.length > 0 && (
                            <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1">
                              <Calendar className="w-3 h-3 shrink-0" />
                              <span>
                                {person.teaching_schedule
                                  .map((s) => `${s.day} (${s.schedule})`)
                                  .join(' · ')}
                              </span>
                            </p>
                          )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {cohortId && (
                          <>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                value={teacherCapInputs[person.id] ?? ''}
                                onChange={(e) =>
                                  setTeacherCapInputs((prev) => ({
                                    ...prev,
                                    [person.id]: e.target.value,
                                  }))
                                }
                                placeholder={
                                  cohortMaxStudents
                                    ? `Tope (${cohortMaxStudents})`
                                    : 'Tope indiv.'
                                }
                                title="Cupo máximo individual (opcional)"
                                className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-xs"
                              />
                              <button
                                type="button"
                                disabled={togglingTeacherId === person.id}
                                onClick={() => handleSaveTeacherCap(person.id)}
                                className="text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg px-2 py-1 cursor-pointer disabled:opacity-50"
                              >
                                OK
                              </button>
                            </div>

                            <button
                              type="button"
                              disabled={togglingTeacherId === person.id}
                              onClick={() =>
                                handleToggleCohortTeacher(
                                  person.id,
                                  !isActiveInCohort
                                )
                              }
                              className={`inline-flex items-center gap-1 text-xs font-semibold rounded-lg px-2.5 py-1 transition-colors cursor-pointer disabled:opacity-50 ${
                                isActiveInCohort
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-blue-600 text-white hover:bg-blue-700'
                              }`}
                            >
                              <Power className="w-3 h-3" />
                              {isActiveInCohort ? 'Desactivar' : 'Activar'}
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setPasswordTarget({
                              id: person.id,
                              fullName: person.full_name,
                              email: person.email,
                              role: person.role,
                            })
                          }
                          title="Ver o cambiar contraseña del profesor"
                          className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg px-2.5 py-1 transition-colors cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3" />
                          Clave
                        </button>
                        <button
                          type="button"
                          disabled={roleUpdatingId === person.id}
                          onClick={() =>
                            handleUpdateRole(person, 'coordinacion')
                          }
                          className="text-xs font-medium text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-lg px-2.5 py-1 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Promover
                        </button>
                        <button
                          type="button"
                          disabled={roleUpdatingId === person.id}
                          onClick={() => handleRemoveTeacher(person)}
                          className="text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg px-2.5 py-1 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Dar de baja
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })()}

      {/* Alumnos */}
      {coordTab === 'alumnos' && (() => {
        const unassignedCount = students.filter(
          (s) => !s.assigned_teacher_id
        ).length;

        return (
          <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-6 py-4 border-b border-slate-100 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-900 flex items-center gap-2">
                    <Users className="w-5 h-5 text-emerald-600" />
                    Alumnos inscriptos
                  </h2>
                  <span className="text-xs font-medium text-slate-500">
                    {filteredStudents.length === students.length
                      ? `${students.length} alumnos`
                      : `${filteredStudents.length} de ${students.length} alumnos`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setImportRole('alumno')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Importar alumnos (Excel)
                  </button>

                  {cohortId && (
                    <button
                      type="button"
                      onClick={() => setShowCertificates(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Award className="w-3.5 h-3.5" />
                      Certificados
                    </button>
                  )}

                  {cohortId && unassignedCount > 0 && (
                    <button
                      type="button"
                      disabled={autoAssigning}
                      onClick={handleAutoAssignPending}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {autoAssigning ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      Asignar pendientes ({unassignedCount})
                    </button>
                  )}
                </div>
              </div>

              {cohortId && unassignedCount > 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Hay <strong>{unassignedCount}</strong> alumnos sin profesor
                    asignado. Podés asignarlos automáticamente entre los
                    profesores activos con cupo disponible.
                  </span>
                </div>
              )}

          {students.length > 0 && (
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => {
                    setStudentSearch(e.target.value);
                    setStudentPage(1);
                  }}
                  placeholder="Buscar por nombre, correo o DNI..."
                  className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <select
                aria-label="Filtrar alumnos por profesor"
                value={teacherFilter}
                onChange={(e) => {
                  setTeacherFilter(e.target.value);
                  setStudentPage(1);
                }}
                className="sm:w-64 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">Todos los profesores</option>
                <option value="unassigned">Sin profesor asignado</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    Prof. {t.full_name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        {students.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Todavía no hay alumnos inscriptos.
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No se encontraron alumnos con ese criterio de búsqueda o filtro.
          </div>
        ) : (
          <>
            <div className="px-6 py-2.5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={
                    paginatedStudents.length > 0 &&
                    paginatedStudents.every((s) =>
                      selectedStudentIds.includes(s.id)
                    )
                  }
                  onChange={(e) => {
                    const pageIds = paginatedStudents.map((s) => s.id);
                    if (e.target.checked) {
                      setSelectedStudentIds((prev) =>
                        Array.from(new Set([...prev, ...pageIds]))
                      );
                    } else {
                      const pageSet = new Set(pageIds);
                      setSelectedStudentIds((prev) =>
                        prev.filter((id) => !pageSet.has(id))
                      );
                    }
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                Seleccionar alumnos de esta página
              </label>

              {selectedStudentIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg">
                    {selectedStudentIds.length} seleccionados
                  </span>
                  <select
                    aria-label="Profesor destino para alumnos seleccionados"
                    value={bulkTeacherId}
                    onChange={(e) => setBulkTeacherId(e.target.value)}
                    className="max-w-full sm:max-w-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700"
                  >
                    <option value="">Sin profesor asignado</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        Prof. {t.full_name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={bulkReassigning}
                    onClick={handleBulkReassign}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {bulkReassigning && (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    )}
                    Cambiar profesor
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedStudentIds([])}
                    className="text-xs text-slate-500 hover:text-slate-700 px-2 py-1 cursor-pointer"
                  >
                    Limpiar
                  </button>
                </div>
              )}
            </div>

            <div className="divide-y divide-slate-100">
              {paginatedStudents.map((student) => {
              const studentAttempts = attempts.filter(
                (a) => a.student_id === student.id
              );
              const bestScore =
                studentAttempts.length > 0
                  ? Math.max(
                      ...studentAttempts.map((a) => Number(a.score_percent))
                    )
                  : null;

              return (
                <div
                  key={student.id}
                  className={`px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    selectedStudentIds.includes(student.id)
                      ? 'bg-blue-50/40'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      aria-label={`Seleccionar a ${student.full_name}`}
                      checked={selectedStudentIds.includes(student.id)}
                      onChange={() => toggleStudentSelection(student.id)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 shrink-0 cursor-pointer"
                    />
                    <div className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                      <GraduationCap className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-sm text-slate-900 truncate">
                        {student.full_name}
                      </p>
                      <p className="text-xs text-slate-500 break-all">
                        {student.email}
                        {student.dni ? ` · DNI ${student.dni}` : ''}
                        {student.phone ? ` · Tel ${student.phone}` : ''}
                      </p>
                      {(student.department ||
                        student.preferred_day ||
                        student.preferred_schedule) && (
                        <p className="text-xs text-slate-400 mt-0.5">
                          {[
                            student.department,
                            student.preferred_day,
                            student.preferred_schedule,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 self-end sm:self-center">
                    {(() => {
                      const enr = enrollments.find(
                        (e) => e.user_id === student.id
                      );
                      if (!enr) return null;
                      return (
                        <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
                          <label className="inline-flex items-center gap-1 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(enr.class_1_attended)}
                              onChange={() =>
                                handleToggleAttendance(
                                  student.id,
                                  'class_1_attended'
                                )
                              }
                              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                            />
                            Clase 1
                          </label>
                          <label className="inline-flex items-center gap-1 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(enr.class_2_attended)}
                              onChange={() =>
                                handleToggleAttendance(
                                  student.id,
                                  'class_2_attended'
                                )
                              }
                              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                            />
                            Clase 2
                          </label>
                        </div>
                      );
                    })()}

                    {(() => {
                      const examPassed = studentAttempts.some((a) => a.passed);
                      const surveyDone = surveyCompletedSet.has(student.id);
                      const certIssue = certificateByStudentId.get(student.id);
                      return (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full ${
                              examPassed
                                ? 'bg-emerald-100 text-emerald-800'
                                : bestScore !== null
                                  ? 'bg-red-100 text-red-800'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            <Award className="w-3.5 h-3.5 shrink-0" />
                            {examPassed
                              ? `Evaluación: Aprobada (${bestScore}%)`
                              : bestScore !== null
                                ? `Evaluación: Desaprobada (${bestScore}%)`
                                : 'Evaluación: Pendiente'}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full ${
                              surveyDone
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {surveyDone
                              ? 'Encuesta: Completa'
                              : 'Encuesta: Pendiente'}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full ${
                              certIssue?.email_sent
                                ? 'bg-blue-100 text-blue-800'
                                : certIssue
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {certIssue?.email_sent
                              ? 'Certificado: Enviado'
                              : certIssue
                                ? 'Certificado: Generado'
                                : 'Certificado: No emitido'}
                          </span>
                          {certIssue?.student_downloaded_at && (
                            <span
                              title={`Descargado el ${new Date(certIssue.student_downloaded_at).toLocaleString('es-AR')}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800"
                            >
                              Descargado por alumno (
                              {new Date(
                                certIssue.student_downloaded_at
                              ).toLocaleDateString('es-AR')}
                              )
                            </span>
                          )}
                          {certIssue?.drive_file_url && (
                            <a
                              href={certIssue.drive_file_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 transition-colors"
                            >
                              Ver en Drive
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {certIssue?.verification_code && (
                            <a
                              href={`/validar/${encodeURIComponent(certIssue.verification_code)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Abrir página pública de validación"
                              className="inline-flex items-center gap-1 text-xs font-mono font-semibold px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors"
                            >
                              {certIssue.verification_code}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      );
                    })()}

                    <div className="flex items-center gap-2 w-full sm:w-auto">
                      <select
                        aria-label={`Profesor asignado para ${student.full_name}`}
                        disabled={assigningId === student.id}
                        value={student.assigned_teacher_id ?? ''}
                        onChange={(e) =>
                          handleAssignTeacher(student.id, e.target.value)
                        }
                        className="flex-1 sm:flex-initial sm:w-auto max-w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Sin profesor asignado</option>
                        {teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            Prof. {t.full_name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setPasswordTarget({
                            id: student.id,
                            fullName: student.full_name,
                            email: student.email,
                            role: student.role,
                          })
                        }
                        title="Ver o cambiar contraseña del alumno"
                        className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer shrink-0"
                      >
                        <KeyRound className="w-3 h-3" />
                        Clave
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            </div>

            <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-600">
                Mostrando {showingFrom}–{showingTo} de {filteredStudents.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeStudentPage <= 1}
                  onClick={() => setStudentPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Anterior
                </button>
                <span className="text-xs font-medium text-slate-600 px-1">
                  Página {safeStudentPage} de {totalStudentPages}
                </span>
                <button
                  type="button"
                  disabled={safeStudentPage >= totalStudentPages}
                  onClick={() =>
                    setStudentPage((p) => Math.min(totalStudentPages, p + 1))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer disabled:cursor-not-allowed"
                >
                  Siguiente
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
        );
      })()}

      <ExcelImportModal
        open={importRole !== null}
        onClose={() => setImportRole(null)}
        role={importRole ?? 'alumno'}
        cohortId={cohortId}
        cohortName={cohortName}
        onCompleted={() => router.refresh()}
      />

      <CertificatesModal
        open={showCertificates}
        onClose={() => setShowCertificates(false)}
        cohortId={cohortId}
        cohortName={cohortName}
        courseId={course?.id ?? null}
      />

      <AdminPasswordModal
        target={passwordTarget}
        onClose={() => setPasswordTarget(null)}
      />
    </div>
  );
}
