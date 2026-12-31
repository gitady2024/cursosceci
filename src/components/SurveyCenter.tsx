'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { postBoardActivity } from '@/lib/announcements';
import type {
  Course,
  Profile,
  Survey,
  SurveyQuestion,
  SurveyQuestionType,
  SurveyResponse,
  SurveyTargetRole,
} from '@/types/database';
import {
  BarChart3,
  CheckCircle2,
  Download,
  FileBarChart2,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';

export function SurveyCenter({
  profile,
  course,
  cohortId = null,
  initialSurveys,
  initialQuestions,
  initialSubmittedIds,
  initialResponses,
}: {
  profile: Profile;
  course: Course | null;
  cohortId?: string | null;
  initialSurveys: Survey[];
  initialQuestions: SurveyQuestion[];
  initialSubmittedIds: string[];
  initialResponses: SurveyResponse[];
}) {
  const isCoord = profile.role === 'coordinacion';

  const [surveys, setSurveys] = useState<Survey[]>(initialSurveys);
  const [questions, setQuestions] =
    useState<SurveyQuestion[]>(initialQuestions);
  const [submittedIds, setSubmittedIds] =
    useState<string[]>(initialSubmittedIds);
  const [responses] = useState<SurveyResponse[]>(initialResponses);

  // Create Survey
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetRole, setTargetRole] = useState<SurveyTargetRole>('all');
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [creating, setCreating] = useState(false);

  // Add Question
  const [editingSurveyId, setEditingSurveyId] = useState<string | null>(null);
  const [qText, setQText] = useState('');
  const [qType, setQType] = useState<SurveyQuestionType>('rating');
  const [qOptionsRaw, setQOptionsRaw] = useState('');

  // Edit Survey metadata & existing questions
  const [editSurveyTitle, setEditSurveyTitle] = useState('');
  const [editSurveyDesc, setEditSurveyDesc] = useState('');
  const [editSurveyTarget, setEditSurveyTarget] =
    useState<SurveyTargetRole>('all');
  const [editSurveyAnon, setEditSurveyAnon] = useState(true);
  const [savingSurveyMeta, setSavingSurveyMeta] = useState(false);

  const [editingSQId, setEditingSQId] = useState<string | null>(null);
  const [editSQText, setEditSQText] = useState('');
  const [editSQType, setEditSQType] = useState<SurveyQuestionType>('rating');
  const [editSQOptionsRaw, setEditSQOptionsRaw] = useState('');
  const [savingSQ, setSavingSQ] = useState(false);

  // Fill Survey
  const [answeringSurvey, setAnsweringSurvey] = useState<Survey | null>(null);
  const [answers, setAnswers] = useState<Record<string, string | number>>({});
  const [submitting, setSubmitting] = useState(false);

  // View Results (Coordinación only)
  const [viewingResultsId, setViewingResultsId] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<'alumno' | 'profesor' | 'all'>(
    'alumno'
  );
  const [error, setError] = useState<string | null>(null);

  async function handleCreateSurvey(e: React.FormEvent) {
    e.preventDefault();
    if (!course) return;
    setCreating(true);
    setError(null);

    const supabase = createClient();
    const { data, error: err } = await supabase
      .from('surveys')
      .insert({
        course_id: course.id,
        cohort_id: cohortId,
        title: title.trim(),
        description: description.trim() || null,
        target_role: targetRole,
        is_anonymous: isAnonymous,
        is_published: false,
        created_by: profile.id,
      })
      .select('*')
      .single<Survey>();

    if (err) {
      setError(err.message);
    } else if (data) {
      setSurveys((prev) => [data, ...prev]);
      setTitle('');
      setDescription('');
      setShowCreate(false);
      openSurveyEditor(data);
    }
    setCreating(false);
  }

  function openSurveyEditor(survey: Survey) {
    setEditingSurveyId(survey.id);
    setEditSurveyTitle(survey.title);
    setEditSurveyDesc(survey.description ?? '');
    setEditSurveyTarget(survey.target_role);
    setEditSurveyAnon(survey.is_anonymous);
    setEditingSQId(null);
    setError(null);
  }

  async function handleSaveSurveyMeta(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSurveyId) return;
    setSavingSurveyMeta(true);

    const supabase = createClient();
    const { data, error: updErr } = await supabase
      .from('surveys')
      .update({
        title: editSurveyTitle.trim(),
        description: editSurveyDesc.trim() || null,
        target_role: editSurveyTarget,
        is_anonymous: editSurveyAnon,
      })
      .eq('id', editingSurveyId)
      .select('*')
      .single<Survey>();

    if (!updErr && data) {
      setSurveys((prev) => prev.map((s) => (s.id === data.id ? data : s)));
    }
    setSavingSurveyMeta(false);
  }

  function startEditSurveyQuestion(q: SurveyQuestion) {
    setEditingSQId(q.id);
    setEditSQText(q.question_text);
    setEditSQType(q.question_type);
    setEditSQOptionsRaw((q.options ?? []).join(', '));
  }

  async function handleSaveSurveyQuestion(e: React.FormEvent, qId: string) {
    e.preventDefault();
    setSavingSQ(true);

    const parsedOptions =
      editSQType === 'choice'
        ? editSQOptionsRaw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : null;

    const supabase = createClient();
    const { data, error: updErr } = await supabase
      .from('survey_questions')
      .update({
        question_text: editSQText.trim(),
        question_type: editSQType,
        options: parsedOptions,
      })
      .eq('id', qId)
      .select('*')
      .single<SurveyQuestion>();

    if (!updErr && data) {
      setQuestions((prev) => prev.map((q) => (q.id === qId ? data : q)));
      setEditingSQId(null);
    }
    setSavingSQ(false);
  }

  async function handleDeleteSurveyQuestion(qId: string) {
    const supabase = createClient();
    const { error: delErr } = await supabase
      .from('survey_questions')
      .delete()
      .eq('id', qId);

    if (!delErr) {
      setQuestions((prev) => prev.filter((q) => q.id !== qId));
    }
  }

  async function handleAddQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSurveyId) return;

    const currentQs = questions.filter((q) => q.survey_id === editingSurveyId);
    const parsedOptions =
      qType === 'choice'
        ? qOptionsRaw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : null;

    const supabase = createClient();
    const { data, error: err } = await supabase
      .from('survey_questions')
      .insert({
        survey_id: editingSurveyId,
        order_index: currentQs.length + 1,
        question_text: qText.trim(),
        question_type: qType,
        options: parsedOptions,
      })
      .select('*')
      .single<SurveyQuestion>();

    if (!err && data) {
      setQuestions((prev) => [...prev, data]);
      setQText('');
      setQOptionsRaw('');
    }
  }

  async function togglePublish(survey: Survey) {
    const supabase = createClient();
    const nextState = !survey.is_published;
    const { error: err } = await supabase
      .from('surveys')
      .update({ is_published: nextState })
      .eq('id', survey.id);

    if (!err) {
      setSurveys((prev) =>
        prev.map((s) =>
          s.id === survey.id ? { ...s, is_published: nextState } : s
        )
      );
      if (nextState && course && survey.target_role !== 'profesor') {
        await supabase.rpc('notify_course_students', {
          p_course_id: course.id,
          p_type: 'survey',
          p_title: `Nueva encuesta disponible: ${survey.title}`,
          p_message: 'Tu opinión nos ayuda a mejorar el curso. Ya podés completarla.',
          p_link_url: '/campus/encuestas',
        });

        await postBoardActivity(supabase, {
          courseId: course.id,
          cohortId,
          authorId: profile.id,
          title: `Nueva encuesta disponible: ${survey.title}`,
          body: `Ya podés responder la encuesta "${survey.title}" en la sección Encuestas.`,
          category: 'encuesta',
        });
      }
    }
  }

  async function handleDeleteSurvey(id: string) {
    const supabase = createClient();
    const { error: err } = await supabase.from('surveys').delete().eq('id', id);
    if (!err) {
      setSurveys((prev) => prev.filter((s) => s.id !== id));
    }
  }

  async function handleSubmitResponse(e: React.FormEvent) {
    e.preventDefault();
    if (!answeringSurvey) return;
    setSubmitting(true);
    setError(null);

    const supabase = createClient();
    const { error: subErr } = await supabase
      .from('survey_submissions')
      .insert({
        survey_id: answeringSurvey.id,
        user_id: profile.id,
      });

    if (subErr) {
      setError('Ya enviaste tu respuesta para esta encuesta.');
      setSubmitting(false);
      return;
    }

    const { error: respErr } = await supabase.from('survey_responses').insert({
      survey_id: answeringSurvey.id,
      respondent_id: answeringSurvey.is_anonymous ? null : profile.id,
      answers,
    });

    if (respErr) {
      setError(respErr.message);
      setSubmitting(false);
      return;
    }

    setSubmittedIds((prev) => [...prev, answeringSurvey.id]);
    setAnsweringSurvey(null);
    setAnswers({});
    setSubmitting(false);
  }

  function exportCsv(survey: Survey) {
    const sQuestions = questions.filter((q) => q.survey_id === survey.id);
    const sResponses = responses.filter((r) => r.survey_id === survey.id);

    const headers = [
      'Fecha',
      ...(survey.is_anonymous ? [] : ['Participante', 'Rol']),
      ...sQuestions.map((q) => `"${q.question_text.replace(/"/g, '""')}"`),
    ];

    const rows = sResponses.map((r) => {
      const cols = [
        new Date(r.submitted_at).toISOString(),
        ...(survey.is_anonymous
          ? []
          : [
              `"${r.profiles?.full_name ?? 'Desconocido'}"`,
              r.profiles?.role ?? '',
            ]),
        ...sQuestions.map((q) => {
          const val = r.answers[q.id] ?? '';
          return `"${String(val).replace(/"/g, '""')}"`;
        }),
      ];
      return cols.join(',');
    });

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `encuesta_${survey.title.replace(/\s+/g, '_')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (answeringSurvey) {
    const sQuestions = questions.filter(
      (q) => q.survey_id === answeringSurvey.id
    );

    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                {answeringSurvey.title}
              </h1>
              <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                {answeringSurvey.is_anonymous && (
                  <>
                    <Lock className="w-3.5 h-3.5 text-emerald-600" />
                    Encuesta anónima ·{' '}
                  </>
                )}
                {answeringSurvey.description}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAnsweringSurvey(null)}
              className="text-sm text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmitResponse} className="space-y-4">
          {sQuestions.map((q, idx) => {
            const prevSection = idx > 0 ? sQuestions[idx - 1].section_title : null;
            const showSectionHeader =
              Boolean(q.section_title) && q.section_title !== prevSection;

            return (
              <div key={q.id} className="space-y-3">
                {showSectionHeader && (
                  <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-2.5 mt-2">
                    <h2 className="text-sm font-bold text-blue-900">
                      {q.section_title}
                    </h2>
                  </div>
                )}

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                  <p className="font-semibold text-sm text-slate-900">
                    {idx + 1}. {q.question_text}
                  </p>

                  {q.question_type === 'rating' && (
                    <div className="flex gap-2">
                      {[1, 2, 3, 4, 5].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({ ...prev, [q.id]: num }))
                          }
                          className={`w-10 h-10 rounded-xl border font-semibold text-sm cursor-pointer ${
                            answers[q.id] === num
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                  )}

                  {q.question_type === 'choice' && q.options && (
                    <div className="space-y-2">
                      {q.options.map((opt) => (
                        <label
                          key={opt}
                          className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer"
                        >
                          <input
                            type="radio"
                            name={`sq-${q.id}`}
                            required
                            checked={answers[q.id] === opt}
                            onChange={() =>
                              setAnswers((prev) => ({ ...prev, [q.id]: opt }))
                            }
                          />
                          {opt}
                        </label>
                      ))}
                    </div>
                  )}

                  {q.question_type === 'text' && (
                    <textarea
                      required
                      rows={3}
                      value={String(answers[q.id] ?? '')}
                      onChange={(e) =>
                        setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder="Escribí tu respuesta..."
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  )}
                </div>
              </div>
            );
          })}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold px-6 py-2.5 text-sm cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              Enviar encuesta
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
          <h1 className="text-2xl font-bold text-slate-900">Encuestas</h1>
          <p className="text-sm text-slate-600 mt-1">
            Encuestas para alumnos y profesores cargadas por Coordinación.
          </p>
        </div>

        {isCoord && (
          <button
            type="button"
            onClick={() => setShowCreate((s) => !s)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" />
            Nueva encuesta
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {isCoord && showCreate && (
        <form
          onSubmit={handleCreateSurvey}
          className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
        >
          <h2 className="font-semibold text-slate-900">Crear encuesta</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Título
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej: Encuesta de satisfacción — Módulo 1"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Destinatarios
              </label>
              <select
                value={targetRole}
                onChange={(e) =>
                  setTargetRole(e.target.value as SurveyTargetRole)
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="all">Alumnos y Profesores</option>
                <option value="alumno">Solo Alumnos</option>
                <option value="profesor">Solo Profesores</option>
              </select>
            </div>
          </div>

          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descripción breve (opcional)"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              Encuesta anónima (si se desmarca, registra el nombre)
            </label>

            <div className="flex gap-2">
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
                Crear encuesta
              </button>
            </div>
          </div>
        </form>
      )}

      {isCoord && editingSurveyId && (
        <div className="bg-white rounded-2xl border-2 border-blue-200 p-6 shadow-xs space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="font-bold text-slate-900 text-lg">
              Revisar y editar encuesta
            </h2>
            <button
              type="button"
              onClick={() => setEditingSurveyId(null)}
              className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cerrar editor
            </button>
          </div>

          {/* Edit Survey Metadata */}
          <form onSubmit={handleSaveSurveyMeta} className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Datos generales de la encuesta
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={editSurveyTitle}
                onChange={(e) => setEditSurveyTitle(e.target.value)}
                placeholder="Título de la encuesta"
                className="sm:col-span-2 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
              <input
                type="text"
                value={editSurveyDesc}
                onChange={(e) => setEditSurveyDesc(e.target.value)}
                placeholder="Descripción"
                className="sm:col-span-2 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
              <select
                value={editSurveyTarget}
                onChange={(e) =>
                  setEditSurveyTarget(e.target.value as SurveyTargetRole)
                }
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="all">Para todos</option>
                <option value="alumno">Solo alumnos</option>
                <option value="profesor">Solo profesores</option>
              </select>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editSurveyAnon}
                  onChange={(e) => setEditSurveyAnon(e.target.checked)}
                />
                Respuestas anónimas
              </label>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSurveyMeta}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold px-4 py-2 text-xs cursor-pointer"
              >
                {savingSurveyMeta && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                Guardar datos
              </button>
            </div>
          </form>

          {/* Existing Survey Questions */}
          {(() => {
            const currentQs = questions.filter(
              (q) => q.survey_id === editingSurveyId
            );
            return (
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Preguntas cargadas ({currentQs.length})
                </h3>
                {currentQs.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Todavía no hay preguntas en esta encuesta.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {currentQs.map((q, idx) => {
                      const prevSection =
                        idx > 0 ? currentQs[idx - 1].section_title : null;
                      const showSection =
                        Boolean(q.section_title) &&
                        q.section_title !== prevSection;

                      return (
                      <div key={q.id} className="space-y-1.5">
                        {showSection && (
                          <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700 pt-2">
                            {q.section_title}
                          </p>
                        )}
                      <div
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
                      >
                        {editingSQId === q.id ? (
                          <form
                            onSubmit={(e) => handleSaveSurveyQuestion(e, q.id)}
                            className="space-y-2.5"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                type="text"
                                required
                                value={editSQText}
                                onChange={(e) => setEditSQText(e.target.value)}
                                className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                              />
                              <select
                                value={editSQType}
                                onChange={(e) =>
                                  setEditSQType(
                                    e.target.value as SurveyQuestionType
                                  )
                                }
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                              >
                                <option value="rating">Escala 1 a 5</option>
                                <option value="choice">Opción múltiple</option>
                                <option value="text">Texto libre</option>
                              </select>
                            </div>
                            {editSQType === 'choice' && (
                              <input
                                type="text"
                                required
                                value={editSQOptionsRaw}
                                onChange={(e) =>
                                  setEditSQOptionsRaw(e.target.value)
                                }
                                placeholder="Opciones separadas por coma"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                              />
                            )}
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingSQId(null)}
                                className="px-3 py-1 rounded-lg border border-slate-300 text-xs cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="submit"
                                disabled={savingSQ}
                                className="px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                              >
                                Guardar pregunta
                              </button>
                            </div>
                          </form>
                        ) : (
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-semibold text-xs text-slate-900">
                                {idx + 1}. {q.question_text}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {q.question_type === 'rating'
                                  ? 'Escala 1 a 5'
                                  : q.question_type === 'text'
                                    ? 'Texto libre'
                                    : `Opciones: ${(q.options ?? []).join(' · ')}`}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => startEditSurveyQuestion(q)}
                                title="Editar pregunta"
                                className="p-1 rounded text-slate-400 hover:text-blue-600 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSurveyQuestion(q.id)}
                                title="Eliminar pregunta"
                                className="p-1 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Add New Survey Question */}
          <form
            onSubmit={handleAddQuestion}
            className="space-y-3 border-t border-slate-100 pt-4"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Agregar nueva pregunta
            </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={qText}
              onChange={(e) => setQText(e.target.value)}
              placeholder="Pregunta..."
              className="sm:col-span-2 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
            <select
              value={qType}
              onChange={(e) => setQType(e.target.value as SurveyQuestionType)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="rating">Escala 1 a 5</option>
              <option value="choice">Opción múltiple</option>
              <option value="text">Texto libre</option>
            </select>
          </div>

          {qType === 'choice' && (
            <input
              type="text"
              required
              value={qOptionsRaw}
              onChange={(e) => setQOptionsRaw(e.target.value)}
              placeholder="Opciones separadas por coma (ej: Excelente, Bueno, Regular)"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          )}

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

      {isCoord && (
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'alumno', label: 'Encuestas para Alumnos' },
              { id: 'profesor', label: 'Encuestas para Profesores' },
              { id: 'all', label: 'Todas' },
            ] as const
          ).map((tab) => {
            const count =
              tab.id === 'all'
                ? surveys.length
                : surveys.filter(
                    (s) => s.target_role === tab.id || s.target_role === 'all'
                  ).length;
            const active = roleFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleFilter(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {(() => {
        const visibleSurveys = isCoord
          ? roleFilter === 'all'
            ? surveys
            : surveys.filter(
                (s) => s.target_role === roleFilter || s.target_role === 'all'
              )
          : surveys.filter(
              (s) =>
                s.is_published &&
                (s.target_role === profile.role || s.target_role === 'all')
            );

        if (visibleSurveys.length === 0) {
          return (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
              No hay encuestas disponibles en esta categoría por el momento.
            </div>
          );
        }

        return (
        <div className="space-y-4">
          {visibleSurveys.map((survey) => {
            const alreadyDone = submittedIds.includes(survey.id);
            const sQuestions = questions.filter(
              (q) => q.survey_id === survey.id
            );
            const sResponses = responses.filter(
              (r) => r.survey_id === survey.id
            );

            return (
              <div
                key={survey.id}
                className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <FileBarChart2 className="w-5 h-5 text-amber-600" />
                      <h2 className="font-bold text-slate-900 text-lg">
                        {survey.title}
                      </h2>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                        {survey.is_anonymous ? 'Anónima' : 'Nominal'}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                        Para:{' '}
                        {survey.target_role === 'all'
                          ? 'Todos'
                          : survey.target_role === 'alumno'
                            ? 'Alumnos'
                            : 'Profesores'}
                      </span>
                    </div>
                    {survey.description && (
                      <p className="text-sm text-slate-600 mt-1">
                        {survey.description}
                      </p>
                    )}
                    <p className="text-xs text-slate-500 mt-1">
                      {sQuestions.length} preguntas
                      {isCoord && ` · ${sResponses.length} respuestas`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {!isCoord &&
                      (alreadyDone ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold">
                          <CheckCircle2 className="w-4 h-4" />
                          Respondida
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={sQuestions.length === 0}
                          onClick={() => setAnsweringSurvey(survey)}
                          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-sm font-semibold cursor-pointer"
                        >
                          Responder encuesta
                        </button>
                      ))}

                    {isCoord && (
                      <>
                        <button
                          type="button"
                          onClick={() => openSurveyEditor(survey)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Revisar / Editar
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setViewingResultsId(
                              viewingResultsId === survey.id ? null : survey.id
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 cursor-pointer"
                        >
                          <BarChart3 className="w-3.5 h-3.5" />
                          Resultados
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePublish(survey)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            survey.is_published
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-600 text-white'
                          }`}
                        >
                          {survey.is_published ? 'Publicada' : 'Publicar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSurvey(survey.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Coordinacion Results Dashboard */}
                {isCoord && viewingResultsId === survey.id && (
                  <div className="pt-4 border-t border-slate-100 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Resultados ({sResponses.length} respuestas)
                      </h3>
                      {sResponses.length > 0 && (
                        <button
                          type="button"
                          onClick={() => exportCsv(survey)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Exportar CSV
                        </button>
                      )}
                    </div>

                    {sQuestions.map((q) => {
                      const vals = sResponses
                        .map((r) => r.answers[q.id])
                        .filter((v) => v !== undefined && v !== '');

                      return (
                        <div
                          key={q.id}
                          className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                        >
                          <p className="text-xs font-semibold text-slate-800">
                            {q.question_text}
                          </p>
                          {q.question_type === 'rating' && vals.length > 0 && (
                            <p className="text-sm font-bold text-blue-700">
                              Promedio:{' '}
                              {(
                                vals.reduce<number>(
                                  (acc, v) => acc + Number(v),
                                  0
                                ) / vals.length
                              ).toFixed(2)}{' '}
                              / 5
                            </p>
                          )}
                          {q.question_type !== 'rating' && (
                            <ul className="space-y-1 text-xs text-slate-700">
                              {vals.map((v, i) => (
                                <li key={i} className="bg-white px-2.5 py-1.5 rounded border border-slate-200">
                                  {String(v)}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        );
      })()}
    </div>
  );
}
