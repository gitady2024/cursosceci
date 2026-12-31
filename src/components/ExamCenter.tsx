'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { postBoardActivity } from '@/lib/announcements';
import type {
  Course,
  CourseModule,
  Exam,
  ExamAttempt,
  ExamQuestionFull,
  ExamQuestionPublic,
  Profile,
} from '@/types/database';
import {
  Award,
  BellRing,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Loader2,
  Pencil,
  Play,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';

export function ExamCenter({
  profile,
  course,
  cohortId = null,
  modules,
  initialExams,
  initialAttempts,
}: {
  profile: Profile;
  course: Course | null;
  cohortId?: string | null;
  modules: CourseModule[];
  initialExams: Exam[];
  initialAttempts: ExamAttempt[];
}) {
  const isCoord = profile.role === 'coordinacion';
  const isTeacher = profile.role === 'profesor';
  const isStudent = profile.role === 'alumno';
  const canCreateExam = isCoord || isTeacher;
  const canManageExam = (exam: Exam) =>
    isCoord || (isTeacher && exam.created_by === profile.id);

  const [exams, setExams] = useState<Exam[]>(initialExams);
  const [attempts, setAttempts] = useState<ExamAttempt[]>(initialAttempts);

  // Create Exam state
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [timeLimit, setTimeLimit] = useState('');
  const [passingScore, setPassingScore] = useState(60);
  const [questionCount, setQuestionCount] = useState(10);
  const [defaultQuestionPoints, setDefaultQuestionPoints] = useState(1);
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [creating, setCreating] = useState(false);

  // Add Question state
  const [managingExamId, setManagingExamId] = useState<string | null>(null);
  const [qText, setQText] = useState('');
  const [qOptions, setQOptions] = useState(['', '', '', '']);
  const [qCorrect, setQCorrect] = useState(0);
  const [qPoints, setQPoints] = useState(1);
  const [qExplanation, setQExplanation] = useState('');
  const [managedQuestions, setManagedQuestions] = useState<ExamQuestionFull[]>(
    []
  );
  const [loadingManagedQs, setLoadingManagedQs] = useState(false);

  // Edit Exam metadata & existing questions
  const [editExamTitle, setEditExamTitle] = useState('');
  const [editExamDesc, setEditExamDesc] = useState('');
  const [editExamPassing, setEditExamPassing] = useState(60);
  const [editExamQuestionCount, setEditExamQuestionCount] = useState(10);
  const [editExamAttempts, setEditExamAttempts] = useState(3);
  const [savingExamMeta, setSavingExamMeta] = useState(false);

  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [editQText, setEditQText] = useState('');
  const [editQOptions, setEditQOptions] = useState<string[]>(['', '', '', '']);
  const [editQCorrect, setEditQCorrect] = useState(0);
  const [editQPoints, setEditQPoints] = useState(1);
  const [editQExplanation, setEditQExplanation] = useState('');
  const [savingQ, setSavingQ] = useState(false);
  const [examQuestionsCount, setExamQuestionsCount] = useState<
    Record<string, number>
  >({});

  // Student: Taking Exam state
  const [activeExam, setActiveExam] = useState<Exam | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionPublic[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [latestResult, setLatestResult] = useState<ExamAttempt | null>(null);
  const [expandedAttemptId, setExpandedAttemptId] = useState<string | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  async function handleCreateExam(e: React.FormEvent) {
    e.preventDefault();
    if (!course) return;
    setCreating(true);
    setError(null);

    const supabase = createClient();
    const safePassing = Math.min(100, Math.max(1, Number(passingScore) || 60));
    const safeCount = Math.min(100, Math.max(1, Number(questionCount) || 10));
    const safeAttempts = Math.min(10, Math.max(1, Number(maxAttempts) || 3));
    const safeDefaultPts = Math.min(100, Math.max(1, Number(defaultQuestionPoints) || 1));

    const { data, error: err } = await supabase
      .from('exams')
      .insert({
        course_id: course.id,
        cohort_id: cohortId,
        module_id: moduleId || null,
        title: title.trim(),
        description: description.trim() || null,
        passing_score: safePassing,
        max_attempts: safeAttempts,
        question_count: safeCount,
        time_limit_minutes: timeLimit ? Number(timeLimit) : null,
        is_published: false,
        created_by: profile.id,
      })
      .select('*')
      .single<Exam>();

    if (err) {
      setError(err.message);
    } else if (data) {
      setExams((prev) => [data, ...prev]);
      setTitle('');
      setDescription('');
      setTimeLimit('');
      setQPoints(safeDefaultPts);
      setShowCreate(false);
      await openExamEditor(data);
    }
    setCreating(false);
  }

  async function openExamEditor(exam: Exam) {
    setManagingExamId(exam.id);
    setEditExamTitle(exam.title);
    setEditExamDesc(exam.description ?? '');
    setEditExamPassing(exam.passing_score);
    setEditExamQuestionCount(exam.question_count);
    setEditExamAttempts(exam.max_attempts);
    setEditingQId(null);
    setError(null);
    setLoadingManagedQs(true);

    const supabase = createClient();
    const { data: qs } = await supabase
      .from('exam_questions')
      .select('*')
      .eq('exam_id', exam.id)
      .order('order_index', { ascending: true })
      .returns<ExamQuestionFull[]>();

    setManagedQuestions(qs ?? []);
    setLoadingManagedQs(false);
  }

  async function handleSaveExamMeta(e: React.FormEvent) {
    e.preventDefault();
    if (!managingExamId) return;
    setSavingExamMeta(true);
    setError(null);

    const supabase = createClient();
    const { data, error: updErr } = await supabase
      .from('exams')
      .update({
        title: editExamTitle.trim(),
        description: editExamDesc.trim() || null,
        passing_score: Math.min(100, Math.max(1, Number(editExamPassing) || 60)),
        question_count: Math.min(
          100,
          Math.max(1, Number(editExamQuestionCount) || 10)
        ),
        max_attempts: Math.min(10, Math.max(1, Number(editExamAttempts) || 3)),
      })
      .eq('id', managingExamId)
      .select('*')
      .single<Exam>();

    if (updErr) {
      setError(updErr.message);
    } else if (data) {
      setExams((prev) => prev.map((x) => (x.id === data.id ? data : x)));
    }
    setSavingExamMeta(false);
  }

  function startEditQuestion(q: ExamQuestionFull) {
    setEditingQId(q.id);
    setEditQText(q.question_text);
    const padded = [...q.options];
    while (padded.length < 4) padded.push('');
    setEditQOptions(padded.slice(0, 4));
    setEditQCorrect(q.correct_option_index);
    setEditQPoints(q.points ?? 1);
    setEditQExplanation(q.explanation ?? '');
  }

  async function handleSaveQuestion(e: React.FormEvent, qId: string) {
    e.preventDefault();
    const cleanOptions = editQOptions.map((o) => o.trim()).filter(Boolean);
    if (cleanOptions.length < 2) {
      setError('Ingresá al menos 2 opciones de respuesta.');
      return;
    }

    setSavingQ(true);
    setError(null);
    const supabase = createClient();
    const { data, error: updErr } = await supabase
      .from('exam_questions')
      .update({
        question_text: editQText.trim(),
        options: cleanOptions,
        correct_option_index: Math.min(editQCorrect, cleanOptions.length - 1),
        points: Math.min(100, Math.max(1, Number(editQPoints) || 1)),
        explanation: editQExplanation.trim() || null,
      })
      .eq('id', qId)
      .select('*')
      .single<ExamQuestionFull>();

    if (updErr) {
      setError(updErr.message);
    } else if (data) {
      setManagedQuestions((prev) =>
        prev.map((x) => (x.id === qId ? data : x))
      );
      setEditingQId(null);
    }
    setSavingQ(false);
  }

  async function handleDeleteQuestion(qId: string) {
    const supabase = createClient();
    const { error: delErr } = await supabase
      .from('exam_questions')
      .delete()
      .eq('id', qId);

    if (!delErr) {
      setManagedQuestions((prev) => prev.filter((q) => q.id !== qId));
    }
  }

  async function handleAddQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!managingExamId) return;
    setError(null);

    const cleanOptions = qOptions.map((o) => o.trim()).filter(Boolean);
    if (cleanOptions.length < 2) {
      setError('Ingresá al menos 2 opciones de respuesta.');
      return;
    }

    const supabase = createClient();
    const currentCount = managedQuestions.length;

    const { data: insertedQ, error: qErr } = await supabase
      .from('exam_questions')
      .insert({
        exam_id: managingExamId,
        order_index: currentCount + 1,
        question_text: qText.trim(),
        options: cleanOptions,
        correct_option_index: Math.min(qCorrect, cleanOptions.length - 1),
        points: Math.min(100, Math.max(1, Number(qPoints) || 1)),
        explanation: qExplanation.trim() || null,
      })
      .select('*')
      .single<ExamQuestionFull>();

    if (qErr) {
      setError(qErr.message);
      return;
    }

    if (insertedQ) {
      setManagedQuestions((prev) => [...prev, insertedQ]);
    }
    setExamQuestionsCount((prev) => ({
      ...prev,
      [managingExamId]: currentCount + 1,
    }));
    setQText('');
    setQOptions(['', '', '', '']);
    setQCorrect(0);
    setQExplanation('');
  }

  async function togglePublish(exam: Exam) {
    const supabase = createClient();
    const nextState = !exam.is_published;
    const { error: updErr } = await supabase
      .from('exams')
      .update({ is_published: nextState })
      .eq('id', exam.id);

    if (!updErr) {
      setExams((prev) =>
        prev.map((x) =>
          x.id === exam.id ? { ...x, is_published: nextState } : x
        )
      );
      if (nextState && course) {
        await supabase.rpc('notify_course_students', {
          p_course_id: course.id,
          p_type: 'exam',
          p_title: `Nuevo examen disponible: ${exam.title}`,
          p_message: `Ya podés rendir la autoevaluación (${exam.question_count} preguntas, aprobación ${exam.passing_score}%, hasta ${exam.max_attempts} oportunidades).`,
          p_link_url: '/campus/examenes',
        });

        await postBoardActivity(supabase, {
          courseId: course.id,
          cohortId,
          authorId: profile.id,
          title: `Examen habilitado: ${exam.title}`,
          body: `Ya está disponible la evaluación "${exam.title}" en la sección Exámenes (${exam.question_count} preguntas, aprobación ${exam.passing_score}%).`,
          category: 'examen',
        });
      }
    }
  }

  async function handleDeleteExam(id: string) {
    const supabase = createClient();
    const { error: delErr } = await supabase.from('exams').delete().eq('id', id);
    if (!delErr) {
      setExams((prev) => prev.filter((e) => e.id !== id));
    }
  }

  async function startExam(exam: Exam) {
    setError(null);
    setLatestResult(null);
    const supabase = createClient();
    const { data, error: rpcErr } = await supabase.rpc(
      'get_exam_questions_for_student',
      { p_exam_id: exam.id }
    );

    if (rpcErr || !data || data.length === 0) {
      setError(
        rpcErr?.message ??
          'Este examen todavía no tiene preguntas cargadas por Coordinación.'
      );
      return;
    }

    setQuestions(data as ExamQuestionPublic[]);
    setAnswers({});
    setActiveExam(exam);
  }

  async function handleSubmitExam(e: React.FormEvent) {
    e.preventDefault();
    if (!activeExam) return;
    setSubmitting(true);
    setError(null);

    const supabase = createClient();
    const { data, error: subErr } = await supabase.rpc('submit_exam_attempt', {
      p_exam_id: activeExam.id,
      p_answers: answers,
    });

    if (subErr) {
      setError(subErr.message);
      setSubmitting(false);
      return;
    }

    const result = data as ExamAttempt;
    setAttempts((prev) => [result, ...prev]);
    setLatestResult(result);
    setActiveExam(null);
    setSubmitting(false);
  }

  // Active Exam Runner View
  if (activeExam) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                {activeExam.title}
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                {questions.length} preguntas · Aprobación:{' '}
                {activeExam.passing_score}%
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveExam(null)}
              className="text-sm text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmitExam} className="space-y-4">
          {questions.map((q, idx) => (
            <div
              key={q.id}
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs"
            >
              <p className="font-semibold text-slate-900 text-sm mb-3">
                {idx + 1}. {q.question_text.replace(/^\s*\d+\.\s*/, '')}{' '}
                {q.points && (
                  <span className="text-xs font-medium text-blue-600 ml-1">
                    ({q.points} {q.points === 1 ? 'pt' : 'pts'})
                  </span>
                )}
              </p>
              <div className="space-y-2">
                {q.options.map((opt, optIdx) => (
                  <label
                    key={optIdx}
                    className={`flex items-center gap-3 p-3 rounded-xl border text-sm cursor-pointer transition-colors ${
                      answers[q.id] === optIdx
                        ? 'border-blue-600 bg-blue-50 text-blue-900 font-medium'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`q-${q.id}`}
                      required
                      checked={answers[q.id] === optIdx}
                      onChange={() =>
                        setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                      }
                      className="text-blue-600"
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold px-6 py-3 text-sm cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Enviar y autoevaluar
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Exámenes y Autoevaluaciones
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Evaluaciones y autoevaluaciones del curso (en cada examen se conserva
            la nota más alta).
          </p>
        </div>

        {canCreateExam && (
          <button
            type="button"
            onClick={() => setShowCreate((s) => !s)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" />
            Crear examen
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Latest Attempt Result Banner */}
      {latestResult && (
        <div
          className={`rounded-2xl border p-6 ${
            latestResult.passed
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-amber-50 border-amber-200'
          }`}
        >
          <div className="flex items-center gap-3">
            {latestResult.passed ? (
              <CheckCircle2 className="w-6 h-6 text-emerald-600" />
            ) : (
              <XCircle className="w-6 h-6 text-amber-600" />
            )}
            <div>
              <h2 className="font-bold text-slate-900">
                Resultado del Intento #{latestResult.attempt_number}:{' '}
                {latestResult.score_percent}% ({latestResult.correct_count}/
                {latestResult.total_questions} correctas)
              </h2>
              <p className="text-sm text-slate-700">
                {latestResult.passed
                  ? '¡Felicitaciones! Aprobaste el examen.'
                  : 'No alcanzaste el porcentaje mínimo de aprobación en este intento. Podés revisar tus errores abajo y volver a rendir si te quedan oportunidades.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Create Exam Form (Coordinacion & Profesor) */}
      {canCreateExam && showCreate && (
        <form
          onSubmit={handleCreateExam}
          className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
        >
          <h2 className="font-semibold text-slate-900">
            Nuevo examen autoevaluable
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Título del examen
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej: Evaluación Módulo 1 — EsencIA"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Módulo asociado (opcional)
              </label>
              <select
                value={moduleId}
                onChange={(e) => setModuleId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Evaluación general</option>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Descripción / Instrucciones
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Cuestionario de opción múltiple..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Límite de tiempo en minutos (opcional)
              </label>
              <input
                type="number"
                min={5}
                value={timeLimit}
                onChange={(e) => setTimeLimit(e.target.value)}
                placeholder="Sin límite"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                % mínimo aprobación
              </label>
              <input
                type="number"
                min={1}
                max={100}
                required
                value={passingScore}
                onChange={(e) => setPassingScore(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Cantidad de preguntas
              </label>
              <input
                type="number"
                min={1}
                max={100}
                required
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Valor por pregunta (pts)
              </label>
              <input
                type="number"
                min={1}
                max={100}
                required
                value={defaultQuestionPoints}
                onChange={(e) =>
                  setDefaultQuestionPoints(Number(e.target.value))
                }
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Máximo de intentos
              </label>
              <input
                type="number"
                min={1}
                max={10}
                required
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              {creating && <Loader2 className="w-4 h-4 animate-spin" />}
              Crear examen
            </button>
          </div>
        </form>
      )}

      {/* Exam Editor & Questions Panel (Coordinacion & Profesor) */}
      {canCreateExam && managingExamId && (
        <div className="bg-white rounded-2xl border-2 border-blue-200 p-6 shadow-xs space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="font-bold text-slate-900 text-lg">
              Revisar y editar evaluación
            </h2>
            <button
              type="button"
              onClick={() => setManagingExamId(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cerrar editor
            </button>
          </div>

          {/* Edit Exam Metadata */}
          <form onSubmit={handleSaveExamMeta} className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Datos generales del examen
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={editExamTitle}
                onChange={(e) => setEditExamTitle(e.target.value)}
                placeholder="Título del examen"
                className="sm:col-span-4 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
              <input
                type="text"
                value={editExamDesc}
                onChange={(e) => setEditExamDesc(e.target.value)}
                placeholder="Descripción / consigna"
                className="sm:col-span-4 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  % mínimo de aprobación
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={editExamPassing}
                  onChange={(e) => setEditExamPassing(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Cantidad de preguntas
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={editExamQuestionCount}
                  onChange={(e) =>
                    setEditExamQuestionCount(Number(e.target.value))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Máximo de intentos
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={editExamAttempts}
                  onChange={(e) => setEditExamAttempts(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div className="flex items-end justify-end">
                <button
                  type="submit"
                  disabled={savingExamMeta}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold px-4 py-2 text-xs cursor-pointer"
                >
                  {savingExamMeta && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  Guardar datos
                </button>
              </div>
            </div>
          </form>

          {/* Existing Questions List */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Preguntas cargadas ({managedQuestions.length} /{' '}
                {editExamQuestionCount} esperadas)
              </h3>
              <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-full">
                Puntaje total:{' '}
                {managedQuestions.reduce((acc, q) => acc + (q.points ?? 1), 0)}{' '}
                pts
              </span>
            </div>
            {loadingManagedQs ? (
              <p className="text-xs text-slate-500">Cargando preguntas...</p>
            ) : managedQuestions.length === 0 ? (
              <p className="text-xs text-slate-500">
                Todavía no hay preguntas en este examen.
              </p>
            ) : (
              <div className="space-y-3">
                {managedQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2"
                  >
                    {editingQId === q.id ? (
                      <form
                        onSubmit={(e) => handleSaveQuestion(e, q.id)}
                        className="space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <input
                            type="text"
                            required
                            value={editQText}
                            onChange={(e) => setEditQText(e.target.value)}
                            className="sm:col-span-3 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm"
                          />
                          <div className="flex items-center gap-2">
                            <label className="text-xs text-slate-600 whitespace-nowrap">
                              Valor (pts):
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={100}
                              required
                              value={editQPoints}
                              onChange={(e) =>
                                setEditQPoints(Number(e.target.value))
                              }
                              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {editQOptions.map((opt, oIdx) => (
                            <div
                              key={oIdx}
                              className="flex items-center gap-2"
                            >
                              <input
                                type="radio"
                                name={`edit-correct-${q.id}`}
                                checked={editQCorrect === oIdx}
                                onChange={() => setEditQCorrect(oIdx)}
                              />
                              <input
                                type="text"
                                required={oIdx < 2}
                                value={opt}
                                onChange={(e) => {
                                  const next = [...editQOptions];
                                  next[oIdx] = e.target.value;
                                  setEditQOptions(next);
                                }}
                                placeholder={`Opción ${oIdx + 1}`}
                                className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                              />
                            </div>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={editQExplanation}
                          onChange={(e) => setEditQExplanation(e.target.value)}
                          placeholder="Explicación (opcional)"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingQId(null)}
                            className="px-3 py-1 rounded-lg border border-slate-300 text-xs cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            disabled={savingQ}
                            className="px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Guardar pregunta
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-xs text-slate-900">
                            {idx + 1}.{' '}
                            {q.question_text.replace(/^\s*\d+\.\s*/, '')}{' '}
                            <span className="text-[11px] font-medium text-blue-600 ml-1">
                              ({q.points ?? 1}{' '}
                              {(q.points ?? 1) === 1 ? 'pt' : 'pts'})
                            </span>
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditQuestion(q)}
                              title="Editar pregunta"
                              className="p-1 rounded text-slate-400 hover:text-blue-600 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteQuestion(q.id)}
                              title="Eliminar pregunta"
                              className="p-1 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs">
                          {q.options.map((opt, oIdx) => (
                            <li
                              key={oIdx}
                              className={`px-2 py-1 rounded ${
                                oIdx === q.correct_option_index
                                  ? 'bg-emerald-100 text-emerald-900 font-semibold'
                                  : 'text-slate-600'
                              }`}
                            >
                              {oIdx === q.correct_option_index ? '✓ ' : '• '}
                              {opt}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add New Question */}
          <form
            onSubmit={handleAddQuestion}
            className="space-y-3 border-t border-slate-100 pt-4"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Agregar nueva pregunta
            </h3>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Enunciado de la pregunta
              </label>
              <input
                type="text"
                required
                value={qText}
                onChange={(e) => setQText(e.target.value)}
                placeholder="¿Qué es un modelo de lenguaje de gran tamaño (LLM)?"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Valor (puntos)
              </label>
              <input
                type="number"
                min={1}
                max={100}
                required
                value={qPoints}
                onChange={(e) => setQPoints(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {qOptions.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="correctOpt"
                  checked={qCorrect === idx}
                  onChange={() => setQCorrect(idx)}
                  title="Marcar como respuesta correcta"
                />
                <input
                  type="text"
                  required={idx < 2}
                  value={opt}
                  onChange={(e) => {
                    const next = [...qOptions];
                    next[idx] = e.target.value;
                    setQOptions(next);
                  }}
                  placeholder={`Opción ${idx + 1}${idx === qCorrect ? ' (Correcta)' : ''}`}
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Explicación / Devolución (opcional, se muestra tras rendir)
            </label>
            <input
              type="text"
              value={qExplanation}
              onChange={(e) => setQExplanation(e.target.value)}
              placeholder="Breve explicación de la respuesta correcta..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2 text-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Agregar pregunta
            </button>
          </div>
          </form>
        </div>
      )}

      {/* Exams List */}
      {exams.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
          Todavía no hay exámenes publicados.
        </div>
      ) : (
        <div className="space-y-4">
          {exams.map((exam) => {
            const myAttempts = attempts.filter(
              (a) => a.exam_id === exam.id && a.student_id === profile.id
            );
            const bestScore =
              myAttempts.length > 0
                ? Math.max(...myAttempts.map((a) => Number(a.score_percent)))
                : null;
            const passed = myAttempts.some((a) => a.passed);
            const attemptsLeft = exam.max_attempts - myAttempts.length;

            return (
              <div
                key={exam.id}
                className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <ClipboardCheck className="w-5 h-5 text-purple-600" />
                      <h2 className="font-bold text-slate-900 text-lg">
                        {exam.title}
                      </h2>
                      {!exam.is_published && (
                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          Borrador
                        </span>
                      )}
                      {isStudent && bestScore !== null && (
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                            passed
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          <Award className="w-3.5 h-3.5" />
                          Mejor nota: {bestScore}%{' '}
                          {passed ? '(Aprobado)' : '(No aprobado)'}
                        </span>
                      )}
                    </div>
                    {exam.description && (
                      <p className="text-sm text-slate-600 mt-1">
                        {exam.description}
                      </p>
                    )}
                    <p className="text-xs text-slate-500 mt-1.5">
                      Aprobación: {exam.passing_score}% · {exam.question_count}{' '}
                      preguntas · Máximo {exam.max_attempts} oportunidades
                      {isStudent &&
                        ` · Te quedan ${Math.max(0, attemptsLeft)} de ${exam.max_attempts} intentos`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {isStudent && (
                      <button
                        type="button"
                        disabled={attemptsLeft <= 0}
                        onClick={() => startExam(exam)}
                        className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white font-semibold px-4 py-2 text-sm cursor-pointer"
                      >
                        <Play className="w-4 h-4" />
                        {attemptsLeft <= 0
                          ? 'Sin intentos disponibles'
                          : myAttempts.length === 0
                            ? 'Rendir examen'
                            : `Reintentar (${myAttempts.length + 1}/${exam.max_attempts})`}
                      </button>
                    )}

                    {canManageExam(exam) && (
                      <>
                        <button
                          type="button"
                          onClick={() => openExamEditor(exam)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Revisar / Editar
                        </button>
                        {isCoord ? (
                          <button
                            type="button"
                            onClick={() => togglePublish(exam)}
                            title={
                              exam.is_published
                                ? 'Clic para desactivar este examen'
                                : 'Clic para activar y notificar a los alumnos'
                            }
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                              exam.is_published
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-blue-600 text-white hover:bg-blue-700'
                            }`}
                          >
                            <BellRing className="w-3.5 h-3.5" />
                            {exam.is_published
                              ? 'Activo · Desactivar'
                              : 'Activar y avisar'}
                          </button>
                        ) : !exam.is_published ? (
                          <button
                            type="button"
                            onClick={() => togglePublish(exam)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer bg-blue-600 text-white hover:bg-blue-700"
                          >
                            <BellRing className="w-3.5 h-3.5" />
                            Activar y avisar
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-100 text-emerald-800">
                            <BellRing className="w-3.5 h-3.5" />
                            Activo
                          </span>
                        )}
                        {(isCoord || !exam.is_published) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteExam(exam.id)}
                            title="Eliminar examen"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Student Attempt History & Feedback */}
                {isStudent && myAttempts.length > 0 && (
                  <div className="pt-4 border-t border-slate-100 space-y-2">
                    <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                      Tus intentos realizados
                    </p>
                    {myAttempts.map((att) => (
                      <div
                        key={att.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm">
                            <span className="font-semibold text-slate-900">
                              Intento #{att.attempt_number}:
                            </span>
                            <span
                              className={`font-bold ${
                                att.passed
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {att.score_percent}% ({att.correct_count}/
                              {att.total_questions})
                            </span>
                            <span className="text-xs text-slate-500">
                              ·{' '}
                              {new Date(att.submitted_at).toLocaleDateString(
                                'es-AR'
                              )}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedAttemptId(
                                expandedAttemptId === att.id ? null : att.id
                              )
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {expandedAttemptId === att.id
                              ? 'Ocultar detalle'
                              : 'Ver aciertos/errores'}
                          </button>
                        </div>

                        {expandedAttemptId === att.id && (
                          <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                            {att.feedback.map((fb, idx) => (
                              <div
                                key={fb.question_id}
                                className={`p-2.5 rounded-lg text-xs border ${
                                  fb.is_correct
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                    : 'bg-red-50 border-red-200 text-red-900'
                                }`}
                              >
                                <p className="font-semibold">
                                  {idx + 1}.{' '}
                                  {fb.question_text.replace(/^\s*\d+\.\s*/, '')}
                                </p>
                                <p className="mt-0.5">
                                  {fb.is_correct
                                    ? '✓ Respuesta correcta'
                                    : `✗ Incorrecta (opción correcta: #${fb.correct_index + 1})`}
                                </p>
                                {fb.explanation && (
                                  <p className="mt-1 text-slate-700">
                                    {fb.explanation}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
