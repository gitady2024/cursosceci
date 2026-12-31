'use client';

import { useState } from 'react';
import type {
  Cohort,
  Course,
  Enrollment,
  Exam,
  ExamAttempt,
  Profile,
  Survey,
  SurveyQuestion,
  SurveyResponse,
} from '@/types/database';
import {
  exportToExcel,
  exportToPdf,
  type ReportTableData,
} from '@/lib/report-export';
import {
  ClipboardCheck,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Users,
} from 'lucide-react';

type ReportTab = 'alumnos' | 'profesores' | 'examenes' | 'encuestas';

export function ReportsCenter({
  course,
  cohort,
  students,
  teachers,
  enrollments,
  exams,
  attempts,
  surveys,
  surveyQuestions,
  surveySubmissions,
  surveyResponses,
}: {
  course: Course | null;
  cohort: Cohort | null;
  students: Profile[];
  teachers: Profile[];
  enrollments: Enrollment[];
  exams: Exam[];
  attempts: ExamAttempt[];
  surveys: Survey[];
  surveyQuestions: SurveyQuestion[];
  surveySubmissions: { survey_id: string; user_id: string }[];
  surveyResponses: SurveyResponse[];
}) {
  const [activeTab, setActiveTab] = useState<ReportTab>('alumnos');

  const courseLabel = course?.title ?? 'Curso';
  const cohortLabel = cohort ? `${cohort.name} (${cohort.code})` : 'General';
  const subtitle = `${courseLabel} · ${cohortLabel} · Emitido el ${new Date().toLocaleDateString('es-AR')}`;
  const filePrefix = (cohort?.code ?? course?.code ?? 'campus')
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '_');

  const teacherById = new Map(teachers.map((t) => [t.id, t]));
  const enrollmentByStudentId = new Map(
    enrollments.map((e) => [e.user_id, e])
  );
  const examIds = new Set(exams.map((e) => e.id));
  const surveyIds = new Set(surveys.map((s) => s.id));

  // 1. Informe de Alumnos
  const studentsReport: ReportTableData = {
    fileName: `${filePrefix}_informe_alumnos`,
    title: 'Informe de Alumnos',
    subtitle,
    sheetName: 'Alumnos',
    headers: [
      'Nombre y apellido',
      'DNI',
      'Email',
      'Teléfono',
      'Nombre y apellido profesor',
      'Email profesor',
      'Asistencia Clase 1',
      'Asistencia Clase 2',
      'Evaluación',
      'Encuesta',
    ],
    rows: students.map((student) => {
      const teacher = student.assigned_teacher_id
        ? teacherById.get(student.assigned_teacher_id)
        : undefined;
      const enrollment = enrollmentByStudentId.get(student.id);
      const passedExam = attempts.some(
        (a) =>
          a.student_id === student.id &&
          (examIds.size === 0 || examIds.has(a.exam_id)) &&
          a.passed
      );
      const completedSurvey = surveySubmissions.some(
        (s) =>
          s.user_id === student.id &&
          (surveyIds.size === 0 || surveyIds.has(s.survey_id))
      );

      return [
        student.full_name,
        student.dni ?? '—',
        student.email,
        student.phone ?? '—',
        teacher?.full_name ?? 'Sin asignar',
        teacher?.email ?? '—',
        enrollment?.class_1_attended ? 'SI' : 'NO',
        enrollment?.class_2_attended ? 'SI' : 'NO',
        passedExam ? 'SI' : 'NO',
        completedSurvey ? 'SI' : 'NO',
      ];
    }),
  };

  // 2. Informe de Profesores
  const teachersReport: ReportTableData = {
    fileName: `${filePrefix}_informe_profesores`,
    title: 'Informe de Profesores',
    subtitle,
    sheetName: 'Profesores',
    headers: ['Nombre y Apellido', 'Email', 'DNI', 'Teléfono'],
    rows: teachers.map((t) => [
      t.full_name,
      t.email,
      t.dni ?? '—',
      t.phone ?? '—',
    ]),
  };

  // 3. Informe de Exámenes
  const studentById = new Map(students.map((s) => [s.id, s]));
  const examById = new Map(exams.map((e) => [e.id, e]));
  const cohortAttempts = attempts.filter(
    (a) => examIds.size === 0 || examIds.has(a.exam_id)
  );

  const examsReport: ReportTableData = {
    fileName: `${filePrefix}_informe_examenes`,
    title: 'Informe de Exámenes',
    subtitle,
    sheetName: 'Exámenes',
    headers: [
      'Examen',
      'Nombre y apellido',
      'DNI',
      'Email',
      'Intento N°',
      'Puntaje (%)',
      'Aprobado',
      'Fecha',
    ],
    rows: cohortAttempts.map((a) => {
      const student = studentById.get(a.student_id);
      const exam = examById.get(a.exam_id);
      return [
        exam?.title ?? 'Examen',
        student?.full_name ?? 'Alumno',
        student?.dni ?? '—',
        student?.email ?? '—',
        a.attempt_number,
        `${a.score_percent}%`,
        a.passed ? 'SI' : 'NO',
        new Date(a.submitted_at).toLocaleDateString('es-AR'),
      ];
    }),
  };

  // 4. Informe de Encuestas
  const surveyById = new Map(surveys.map((s) => [s.id, s]));
  const questionById = new Map(surveyQuestions.map((q) => [q.id, q]));

  const surveysReport: ReportTableData = {
    fileName: `${filePrefix}_informe_encuestas`,
    title: 'Informe de Encuestas',
    subtitle,
    sheetName: 'Encuestas',
    headers: ['Encuesta', 'Respondente', 'Fecha', 'Respuestas'],
    rows: surveyResponses.map((r) => {
      const survey = surveyById.get(r.survey_id);
      const respondent = survey?.is_anonymous
        ? 'Anónimo'
        : r.profiles?.full_name ?? 'Usuario';
      const summary = Object.entries(r.answers ?? {})
        .map(([qId, val]) => {
          const qText = questionById.get(qId)?.question_text ?? qId;
          return `${qText}: ${val}`;
        })
        .join(' | ');

      return [
        survey?.title ?? 'Encuesta',
        respondent,
        new Date(r.submitted_at).toLocaleDateString('es-AR'),
        summary || '—',
      ];
    }),
  };

  const reportsMap: Record<ReportTab, ReportTableData> = {
    alumnos: studentsReport,
    profesores: teachersReport,
    examenes: examsReport,
    encuestas: surveysReport,
  };

  const currentReport = reportsMap[activeTab];

  const tabs: {
    id: ReportTab;
    label: string;
    count: number;
    icon: typeof Users;
  }[] = [
    {
      id: 'alumnos',
      label: 'Alumnos',
      count: studentsReport.rows.length,
      icon: GraduationCap,
    },
    {
      id: 'profesores',
      label: 'Profesores',
      count: teachersReport.rows.length,
      icon: Users,
    },
    {
      id: 'examenes',
      label: 'Exámenes',
      count: examsReport.rows.length,
      icon: ClipboardCheck,
    },
    {
      id: 'encuestas',
      label: 'Encuestas',
      count: surveysReport.rows.length,
      icon: FileBarChart2,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Informes</h1>
          <p className="text-sm text-slate-600 mt-1">
            Exportá los reportes de <strong>{courseLabel}</strong> ·{' '}
            <strong>{cohortLabel}</strong> en Excel o PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportToExcel(currentReport)}
            disabled={currentReport.rows.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Descargar Excel
          </button>
          <button
            type="button"
            onClick={() => exportToPdf(currentReport)}
            disabled={currentReport.rows.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            Descargar PDF
          </button>
        </div>
      </div>

      {/* Selector de tipo de informe */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center justify-between rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                active
                  ? 'border-blue-600 bg-blue-50/60 text-blue-900'
                  : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="font-semibold text-sm">{tab.label}</span>
              </div>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Vista previa de la tabla */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-bold text-slate-900">{currentReport.title}</h2>
          <span className="text-xs text-slate-500">
            {currentReport.rows.length} registros
          </span>
        </div>

        {currentReport.rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No hay registros para mostrar en este informe para la cohorte
            seleccionada.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  {currentReport.headers.map((header) => (
                    <th
                      key={header}
                      className="px-4 py-3 font-semibold text-slate-700 whitespace-nowrap"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {currentReport.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50/70">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="px-4 py-3 text-slate-700 whitespace-nowrap max-w-[280px] truncate"
                        title={String(cell)}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
