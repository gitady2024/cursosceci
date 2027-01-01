'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { postBoardActivity } from '@/lib/announcements';
import type {
  AttendanceSubmission,
  Cohort,
  Course,
  Enrollment,
  Profile,
} from '@/types/database';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  Power,
  Search,
  UserCheck,
  XCircle,
} from 'lucide-react';

const CLASS_1_DURATIONS = ['1,5 horas', '2 horas', 'Más de 2 horas'] as const;
const CLASS_2_DURATIONS = [
  '1 hora',
  '1,5 horas',
  '2 horas',
  'Mas de 2 horas',
] as const;

function todayDdMmYy(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yy = String(now.getFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

export function AttendanceManager({
  profile,
  course,
  cohort: initialCohort,
  students,
  teachers,
  initialEnrollments,
  initialSubmissions,
  assignedTeacherName = '',
}: {
  profile: Profile;
  course: Course | null;
  cohort: Cohort | null;
  students: Profile[];
  teachers: Profile[];
  initialEnrollments: Enrollment[];
  initialSubmissions: AttendanceSubmission[];
  assignedTeacherName?: string;
}) {
  const isStudent = profile.role === 'alumno';
  const [cohort, setCohort] = useState<Cohort | null>(initialCohort);
  const [enrollments, setEnrollments] =
    useState<Enrollment[]>(initialEnrollments);
  const [submissions, setSubmissions] =
    useState<AttendanceSubmission[]>(initialSubmissions);
  const [search, setSearch] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('all');
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [togglingClass, setTogglingClass] = useState<1 | 2 | null>(null);

  // Student form state
  const [activeFormClass, setActiveFormClass] = useState<1 | 2 | null>(null);
  const [studentName, setStudentName] = useState(profile.full_name);
  const [studentEmail, setStudentEmail] = useState(profile.email);
  const [studentDni, setStudentDni] = useState(profile.dni ?? '');
  const [classDate, setClassDate] = useState(todayDdMmYy);
  const [teacherName, setTeacherName] = useState(assignedTeacherName);
  const [classDuration, setClassDuration] = useState('');
  const [favoriteTopics, setFavoriteTopics] = useState('');
  const [modality, setModality] = useState<'Presencial' | 'Online (por Internet)'>(
    'Online (por Internet)'
  );
  const [establishment, setEstablishment] = useState('');
  const [submittingForm, setSubmittingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const teacherById = new Map(teachers.map((t) => [t.id, t]));
  const enrollmentByUserId = new Map(enrollments.map((e) => [e.user_id, e]));

  function getSubmission(studentId: string, classNumber: 1 | 2) {
    return submissions.find(
      (s) => s.student_id === studentId && s.class_number === classNumber
    );
  }

  async function handleToggle(
    studentId: string,
    field: 'class_1_attended' | 'class_2_attended'
  ) {
    const enrollment = enrollmentByUserId.get(studentId);
    if (!enrollment) return;

    const key = `${enrollment.id}:${field}`;
    setSavingKey(key);
    const nextValue = !Boolean(enrollment[field]);

    const supabase = createClient();
    const { error } = await supabase
      .from('enrollments')
      .update({ [field]: nextValue })
      .eq('id', enrollment.id);

    if (!error) {
      setEnrollments((prev) =>
        prev.map((e) =>
          e.id === enrollment.id ? { ...e, [field]: nextValue } : e
        )
      );
    }
    setSavingKey(null);
  }

  async function handleToggleFormOpen(classNumber: 1 | 2) {
    if (!cohort) return;
    setTogglingClass(classNumber);
    const field =
      classNumber === 1
        ? 'class_1_attendance_open'
        : 'class_2_attendance_open';
    const nextOpen = !Boolean(cohort[field]);

    const supabase = createClient();
    const { error } = await supabase
      .from('cohorts')
      .update({ [field]: nextOpen })
      .eq('id', cohort.id);

    if (!error) {
      setCohort((prev) => (prev ? { ...prev, [field]: nextOpen } : prev));
      if (nextOpen && course) {
        await postBoardActivity(supabase, {
          courseId: course.id,
          cohortId: cohort.id,
          authorId: profile.id,
          title: `Asistencia Clase ${classNumber} habilitada`,
          body: `Ya podés registrar tu asistencia a la Clase Sincrónica ${classNumber} desde la pestaña Asistencias.`,
          category: 'clase',
        });
      }
    }
    setTogglingClass(null);
  }

  function openStudentForm(classNumber: 1 | 2) {
    setActiveFormClass(classNumber);
    setClassDuration('');
    setFavoriteTopics('');
    setEstablishment('');
    setFormError(null);
  }

  async function handleSubmitAttendanceForm(e: React.FormEvent) {
    e.preventDefault();
    if (!cohort || !activeFormClass) return;

    if (!/^\d{6,12}$/.test(studentDni.trim())) {
      setFormError(
        'Ingresá tu DNI usando solo números, sin puntos, guiones ni espacios.'
      );
      return;
    }

    if (!classDuration) {
      setFormError('Seleccioná cuánto tiempo duró la clase.');
      return;
    }

    setFormError(null);
    setSubmittingForm(true);

    const supabase = createClient();
    const { data, error } = await supabase
      .from('attendance_submissions')
      .insert({
        cohort_id: cohort.id,
        student_id: profile.id,
        class_number: activeFormClass,
        student_name: studentName.trim(),
        student_email: studentEmail.trim(),
        student_dni: studentDni.trim(),
        class_date: classDate.trim(),
        teacher_name: teacherName.trim(),
        class_duration: classDuration,
        favorite_topics: favoriteTopics.trim(),
        modality,
        establishment:
          modality === 'Presencial' ? establishment.trim() || null : null,
      })
      .select('*')
      .single<AttendanceSubmission>();

    if (error) {
      setFormError(
        error.message.includes('duplicate')
          ? `Ya registraste tu asistencia a la Clase ${activeFormClass}.`
          : `No se pudo registrar la asistencia: ${error.message}`
      );
      setSubmittingForm(false);
      return;
    }

    setSubmissions((prev) => [...prev, data]);
    const attendedField =
      activeFormClass === 1 ? 'class_1_attended' : 'class_2_attended';
    setEnrollments((prev) =>
      prev.map((enr) =>
        enr.user_id === profile.id ? { ...enr, [attendedField]: true } : enr
      )
    );
    setActiveFormClass(null);
    setSubmittingForm(false);
  }

  // Vista para Alumno: puede completar el formulario cuando el profesor lo habilite
  if (isStudent) {
    const myEnrollment = enrollmentByUserId.get(profile.id);
    const c1Sub = getSubmission(profile.id, 1);
    const c2Sub = getSubmission(profile.id, 2);
    const c1Attended = Boolean(myEnrollment?.class_1_attended || c1Sub);
    const c2Attended = Boolean(myEnrollment?.class_2_attended || c2Sub);

    const classes = [
      {
        num: 1 as const,
        label: 'Asistencia a Clase Sincrónica 1',
        attended: c1Attended,
        isOpen: Boolean(cohort?.class_1_attendance_open),
        submission: c1Sub,
      },
      {
        num: 2 as const,
        label: 'Asistencia a Clase Sincrónica 2',
        attended: c2Attended,
        isOpen: Boolean(cohort?.class_2_attendance_open),
        submission: c2Sub,
      },
    ];

    const durationOptions =
      activeFormClass === 1 ? CLASS_1_DURATIONS : CLASS_2_DURATIONS;

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Asistencias</h1>
          <p className="text-sm text-slate-600 mt-1">
            Registrá tu asistencia a las clases sincrónicas de{' '}
            {course?.title ?? 'el curso'}
            {cohort ? ` · ${cohort.name}` : ''}.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {classes.map((item) => (
            <div
              key={item.num}
              className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between gap-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-base font-semibold text-slate-900">
                    {item.label}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {item.attended
                      ? item.submission
                        ? `Registrada el ${item.submission.class_date} · ${item.submission.class_duration} · ${item.submission.modality}`
                        : 'Asistencia confirmada (PRESENTE)'
                      : item.isOpen
                        ? 'Formulario habilitado por tu profesor/a. Completalo y envialo para quedar PRESENTE.'
                        : 'Tu profesor/a aún no habilitó el registro de asistencia para esta clase.'}
                  </p>
                </div>

                {item.attended ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                    PRESENTE
                  </span>
                ) : item.isOpen ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 text-xs font-semibold shrink-0">
                    <Clock className="w-3.5 h-3.5" />
                    Habilitada
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold shrink-0">
                    <XCircle className="w-4 h-4" />
                    Cerrada
                  </span>
                )}
              </div>

              {!item.attended && item.isOpen && (
                <button
                  type="button"
                  onClick={() => openStudentForm(item.num)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 px-4 text-sm cursor-pointer"
                >
                  <ClipboardCheck className="w-4 h-4" />
                  Registrar mi asistencia (Clase {item.num})
                </button>
              )}
            </div>
          ))}
        </div>

        {activeFormClass !== null && (
          <form
            onSubmit={handleSubmitAttendanceForm}
            className="bg-white rounded-2xl border border-blue-200 p-6 shadow-sm space-y-5"
          >
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Asistencia a Clase Sincrónica {activeFormClass}
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Completá todos los campos obligatorios y presioná{' '}
                <strong>Enviar asistencia</strong> para que tu estado sea{' '}
                <strong>PRESENTE</strong>.
              </p>
            </div>

            {formError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Apellido y nombre del alumno{' '}
                  <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email del alumno (el mismo con el que se registró){' '}
                  <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={studentEmail}
                  onChange={(e) => setStudentEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Identificación / DNI (sin puntos, guiones ni espacios){' '}
                  <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={studentDni}
                  onChange={(e) =>
                    setStudentDni(e.target.value.replace(/\D/g, ''))
                  }
                  placeholder="Ej: 40123456"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Fecha de la clase (formato DD/MM/AA){' '}
                  <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={classDate}
                  onChange={(e) => setClassDate(e.target.value)}
                  placeholder="DD/MM/AA"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nombre y Apellido del Profesor{' '}
                  <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={teacherName}
                  onChange={(e) => setTeacherName(e.target.value)}
                  placeholder="Nombre y Apellido de tu profesor/a"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  ¿Cuánto tiempo duró la clase?{' '}
                  <span className="text-red-500">*</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {durationOptions.map((opt) => (
                    <label
                      key={opt}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs cursor-pointer ${
                        classDuration === opt
                          ? 'border-blue-500 bg-blue-50 text-blue-900 font-semibold'
                          : 'border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="classDuration"
                        value={opt}
                        checked={classDuration === opt}
                        onChange={() => setClassDuration(opt)}
                        className="text-blue-600"
                      />
                      {opt}
                    </label>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Indique cuál/es tema/s de la clase le interesaron más{' '}
                  <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={2}
                  value={favoriteTopics}
                  onChange={(e) => setFavoriteTopics(e.target.value)}
                  placeholder="Escribí los temas que más te interesaron..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Indique si la clase fue presencial u Online{' '}
                  <span className="text-red-500">*</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {(['Online (por Internet)', 'Presencial'] as const).map(
                    (opt) => (
                      <label
                        key={opt}
                        className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs cursor-pointer ${
                          modality === opt
                            ? 'border-blue-500 bg-blue-50 text-blue-900 font-semibold'
                            : 'border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name="modality"
                          value={opt}
                          checked={modality === opt}
                          onChange={() => setModality(opt)}
                          className="text-blue-600"
                        />
                        {opt}
                      </label>
                    )
                  )}
                </div>
              </div>

              {modality === 'Presencial' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Si la clase fue presencial, indique el Establecimiento donde
                    se dictó la clase
                  </label>
                  <input
                    type="text"
                    value={establishment}
                    onChange={(e) => setEstablishment(e.target.value)}
                    placeholder="Nombre del establecimiento"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActiveFormClass(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingForm}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {submittingForm && <Loader2 className="w-4 h-4 animate-spin" />}
                Enviar asistencia
              </button>
            </div>
          </form>
        )}
      </div>
    );
  }

  // Vista para Coordinación y Profesores
  const query = search.trim().toLowerCase();
  const hasUnassigned = students.some((s) => !s.assigned_teacher_id);
  const sortedTeachers = [...teachers].sort((a, b) =>
    a.full_name.localeCompare(b.full_name, 'es')
  );

  const filteredStudents = students.filter((s) => {
    if (selectedTeacherId === 'unassigned') {
      if (s.assigned_teacher_id) return false;
    } else if (selectedTeacherId !== 'all') {
      if (s.assigned_teacher_id !== selectedTeacherId) return false;
    }

    if (!query) return true;
    const teacherNameStr = s.assigned_teacher_id
      ? (teacherById.get(s.assigned_teacher_id)?.full_name ?? '').toLowerCase()
      : '';
    return (
      s.full_name.toLowerCase().includes(query) ||
      s.email.toLowerCase().includes(query) ||
      (s.dni ?? '').toLowerCase().includes(query) ||
      teacherNameStr.includes(query)
    );
  });

  const c1Count = filteredStudents.filter(
    (s) => enrollmentByUserId.get(s.id)?.class_1_attended
  ).length;
  const c2Count = filteredStudents.filter(
    (s) => enrollmentByUserId.get(s.id)?.class_2_attended
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Asistencias</h1>
          <p className="text-sm text-slate-600 mt-1">
            Activá los formularios de asistencia para los alumnos y revisá la
            planilla · {course?.title ?? 'Curso'}
            {cohort ? ` · ${cohort.name}` : ''}.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs font-semibold">
          <span className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-800 border border-blue-200">
            Clase 1: {c1Count}/{filteredStudents.length}
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200">
            Clase 2: {c2Count}/{filteredStudents.length}
          </span>
        </div>
      </div>

      {/* Activación de formularios de asistencia por el Profesor / Coordinación */}
      {cohort && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {([1, 2] as const).map((num) => {
            const isOpen = Boolean(
              num === 1
                ? cohort.class_1_attendance_open
                : cohort.class_2_attendance_open
            );
            return (
              <div
                key={num}
                className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-4 shadow-xs"
              >
                <div>
                  <p className="font-semibold text-sm text-slate-900">
                    Formulario Asistencia Clase {num}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isOpen
                      ? 'Habilitado: los alumnos ya pueden registrar su asistencia.'
                      : 'Cerrado: activalo durante la clase para que los alumnos se registren.'}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={togglingClass === num}
                  onClick={() => handleToggleFormOpen(num)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer shrink-0 transition-colors ${
                    isOpen
                      ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  {isOpen ? 'Habilitada (Cerrar)' : 'Activar asistencia'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por alumno, DNI, email o profesor..."
            className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <select
          aria-label="Filtrar alumnos por profesor"
          value={selectedTeacherId}
          onChange={(e) => setSelectedTeacherId(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 sm:w-64"
        >
          <option value="all">
            Todos los profesores ({students.length})
          </option>
          {sortedTeachers.map((t) => {
            const count = students.filter(
              (s) => s.assigned_teacher_id === t.id
            ).length;
            return (
              <option key={t.id} value={t.id}>
                {t.full_name} ({count})
              </option>
            );
          })}
          {hasUnassigned && (
            <option value="unassigned">
              Sin profesor asignado (
              {students.filter((s) => !s.assigned_teacher_id).length})
            </option>
          )}
        </select>
      </div>

      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-blue-600" />
            Planilla de Asistencia
          </h2>
          <span className="text-xs text-slate-500">
            {filteredStudents.length} alumnos
          </span>
        </div>

        {filteredStudents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No se encontraron alumnos para esta búsqueda o cohorte.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="px-6 py-3 font-semibold">Alumno</th>
                  <th className="px-4 py-3 font-semibold">DNI</th>
                  <th className="px-4 py-3 font-semibold">Profesor</th>
                  <th className="px-4 py-3 font-semibold text-center">
                    Clase 1
                  </th>
                  <th className="px-4 py-3 font-semibold text-center">
                    Clase 2
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((student) => {
                  const enr = enrollmentByUserId.get(student.id);
                  const teacher = student.assigned_teacher_id
                    ? teacherById.get(student.assigned_teacher_id)
                    : undefined;
                  const sub1 = getSubmission(student.id, 1);
                  const sub2 = getSubmission(student.id, 2);

                  return (
                    <tr key={student.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-3.5">
                        <p className="font-medium text-slate-900">
                          {student.full_name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {student.email}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        {student.dni ?? '—'}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        {teacher?.full_name ?? 'Sin asignar'}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        {enr ? (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <input
                              type="checkbox"
                              aria-label={`Asistencia Clase 1 de ${student.full_name}`}
                              disabled={
                                savingKey === `${enr.id}:class_1_attended`
                              }
                              checked={Boolean(enr.class_1_attended)}
                              onChange={() =>
                                handleToggle(student.id, 'class_1_attended')
                              }
                              className="h-4 w-4 rounded border-slate-300 text-blue-600 cursor-pointer"
                            />
                            {sub1 && (
                              <span
                                title={`Tema: ${sub1.favorite_topics}`}
                                className="text-[10px] text-emerald-700 font-medium"
                              >
                                Form ({sub1.class_duration})
                              </span>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        {enr ? (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <input
                              type="checkbox"
                              aria-label={`Asistencia Clase 2 de ${student.full_name}`}
                              disabled={
                                savingKey === `${enr.id}:class_2_attended`
                              }
                              checked={Boolean(enr.class_2_attended)}
                              onChange={() =>
                                handleToggle(student.id, 'class_2_attended')
                              }
                              className="h-4 w-4 rounded border-slate-300 text-blue-600 cursor-pointer"
                            />
                            {sub2 && (
                              <span
                                title={`Tema: ${sub2.favorite_topics}`}
                                className="text-[10px] text-emerald-700 font-medium"
                              >
                                Form ({sub2.class_duration})
                              </span>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
