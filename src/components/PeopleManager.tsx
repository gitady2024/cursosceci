'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  generateSecurePassword,
  PASSWORD_RULE_TEXT,
  validatePassword,
} from '@/lib/password';
import type {
  Course,
  Enrollment,
  ExamAttempt,
  Profile,
  TeacherScheduleSlot,
} from '@/types/database';
import { TeacherInvitesPanel } from './TeacherInvitesPanel';
import {
  Award,
  Calendar,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  KeyRound,
  Loader2,
  Plus,
  Search,
  Shield,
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
  initialPeople,
  initialEnrollments = [],
  attempts,
}: {
  profile: Profile;
  course: Course | null;
  cohortId?: string | null;
  initialPeople: Profile[];
  initialEnrollments?: Enrollment[];
  attempts: ExamAttempt[];
}) {
  const isTeacher = profile.role === 'profesor';
  const isStudent = profile.role === 'alumno';

  const [people, setPeople] = useState<Profile[]>(initialPeople);
  const [enrollments, setEnrollments] =
    useState<Enrollment[]>(initialEnrollments);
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
      setPeople((prev) =>
        prev.map((p) =>
          p.id === studentId ? { ...p, assigned_teacher_id: nextTeacherId } : p
        )
      );
    }
    setAssigningId(null);
  }

  async function handleUpdateRole(
    person: Profile,
    nextRole: 'coordinacion' | 'profesor' | 'alumno'
  ) {
    if (person.id === profile.id && nextRole !== 'coordinacion') {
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
      {coordTab === 'profesores' && (
        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-indigo-600" />
              Profesores
            </h2>
            <span className="text-xs font-medium text-slate-500">
              {teachers.length} profesores
            </span>
          </div>
          {teachers.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Todavía no hay profesores dados de alta.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {teachers.map((person) => (
                <div
                  key={person.id}
                  className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-sm text-slate-900 truncate">
                      {person.full_name}
                    </p>
                    <p className="text-xs text-slate-500 break-words">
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
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                      Profesor/a
                    </span>
                    <button
                      type="button"
                      disabled={roleUpdatingId === person.id}
                      onClick={() => handleUpdateRole(person, 'coordinacion')}
                      className="text-xs font-medium text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-lg px-2.5 py-1 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Promover a Coordinación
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
              ))}
            </div>
          )}
        </section>
      )}

      {/* Alumnos */}
      {coordTab === 'alumnos' && (
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-6 py-4 border-b border-slate-100 space-y-3">
          <div className="flex items-center justify-between">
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
                  className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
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

                    {bestScore !== null && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                        <Award className="w-3.5 h-3.5 text-amber-600" />
                        Mejor examen: {bestScore}%
                      </span>
                    )}

                    <select
                      aria-label={`Profesor asignado para ${student.full_name}`}
                      disabled={assigningId === student.id}
                      value={student.assigned_teacher_id ?? ''}
                      onChange={(e) =>
                        handleAssignTeacher(student.id, e.target.value)
                      }
                      className="w-full sm:w-auto max-w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                      disabled={roleUpdatingId === student.id}
                      onClick={() => handleUpdateRole(student, 'coordinacion')}
                      className="text-xs font-medium text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer disabled:opacity-50"
                      title="Promover este usuario a Coordinación"
                    >
                      Promover a Coordinación
                    </button>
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
      )}
    </div>
  );
}
