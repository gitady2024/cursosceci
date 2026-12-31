'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type {
  Cohort,
  Consultation,
  ConsultationMessage,
  ConsultationStatus,
  Course,
  Profile,
} from '@/types/database';
import {
  CheckCircle2,
  Clock,
  HelpCircle,
  Lock,
  MessageCircle,
  Plus,
  Send,
  UserCheck,
} from 'lucide-react';

const STATUS_BADGES: Record<
  ConsultationStatus,
  { label: string; className: string }
> = {
  abierta: {
    label: 'Pendiente',
    className: 'bg-amber-100 text-amber-800',
  },
  respondida: {
    label: 'Respondida',
    className: 'bg-emerald-100 text-emerald-800',
  },
  cerrada: {
    label: 'Cerrada',
    className: 'bg-slate-100 text-slate-600',
  },
};

export function ConsultationCenter({
  profile,
  course,
  cohort,
  assignedTeacher,
  teachers,
  initialConsultations,
  initialMessages,
}: {
  profile: Profile;
  course: Course | null;
  cohort: Cohort | null;
  assignedTeacher: Pick<Profile, 'id' | 'full_name' | 'email'> | null;
  teachers: Pick<Profile, 'id' | 'full_name' | 'email'>[];
  initialConsultations: Consultation[];
  initialMessages: ConsultationMessage[];
}) {
  const router = useRouter();
  const isStudent = profile.role === 'alumno';
  const isTeacher = profile.role === 'profesor';
  const isCoord = profile.role === 'coordinacion';

  const [consultations, setConsultations] =
    useState<Consultation[]>(initialConsultations);
  const [messages, setMessages] =
    useState<ConsultationMessage[]>(initialMessages);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialConsultations[0]?.id ?? null
  );

  // Filters for teacher / coord
  const [statusFilter, setStatusFilter] = useState<ConsultationStatus | 'all'>(
    'all'
  );
  const [teacherFilter, setTeacherFilter] = useState<string>('all');

  // New consultation form (student)
  const [showNewForm, setShowNewForm] = useState(false);
  const [subject, setSubject] = useState('');
  const [firstMessage, setFirstMessage] = useState('');
  const [creating, setCreating] = useState(false);

  // Reply box
  const [replyBody, setReplyBody] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreateConsultation(e: React.FormEvent) {
    e.preventDefault();
    if (!course || !assignedTeacher) return;

    setCreating(true);
    setError(null);
    const supabase = createClient();

    const { data: createdCons, error: consErr } = await supabase
      .from('consultations')
      .insert({
        course_id: course.id,
        cohort_id: cohort?.id ?? null,
        student_id: profile.id,
        teacher_id: assignedTeacher.id,
        subject: subject.trim(),
        status: 'abierta',
      })
      .select(
        '*, student:student_id(id, full_name, email), teacher:teacher_id(id, full_name, email)'
      )
      .single<Consultation>();

    if (consErr || !createdCons) {
      setError(consErr?.message ?? 'No se pudo crear la consulta.');
      setCreating(false);
      return;
    }

    const { data: createdMsg, error: msgErr } = await supabase
      .from('consultation_messages')
      .insert({
        consultation_id: createdCons.id,
        sender_id: profile.id,
        body: firstMessage.trim(),
      })
      .select('*, sender:sender_id(id, full_name, role)')
      .single<ConsultationMessage>();

    if (msgErr) {
      setError(msgErr.message);
      setCreating(false);
      return;
    }

    setConsultations((prev) => [createdCons, ...prev]);
    if (createdMsg) {
      setMessages((prev) => [...prev, createdMsg]);
    }
    setSelectedId(createdCons.id);
    setSubject('');
    setFirstMessage('');
    setShowNewForm(false);
    setCreating(false);
    window.dispatchEvent(new Event('consultations-updated'));
    router.refresh();
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !replyBody.trim()) return;

    setSendingReply(true);
    setError(null);
    const supabase = createClient();

    const { data: createdMsg, error: msgErr } = await supabase
      .from('consultation_messages')
      .insert({
        consultation_id: selectedId,
        sender_id: profile.id,
        body: replyBody.trim(),
      })
      .select('*, sender:sender_id(id, full_name, role)')
      .single<ConsultationMessage>();

    if (msgErr) {
      setError(msgErr.message);
      setSendingReply(false);
      return;
    }

    if (createdMsg) {
      setMessages((prev) => [...prev, createdMsg]);
    }
    const nextStatus: ConsultationStatus = isTeacher ? 'respondida' : 'abierta';
    setConsultations((prev) =>
      prev.map((c) =>
        c.id === selectedId
          ? {
              ...c,
              status: nextStatus,
              updated_at: new Date().toISOString(),
            }
          : c
      )
    );
    setReplyBody('');
    setSendingReply(false);
    window.dispatchEvent(new Event('consultations-updated'));
    router.refresh();
  }

  async function handleToggleClose(cons: Consultation) {
    const nextStatus: ConsultationStatus =
      cons.status === 'cerrada' ? 'respondida' : 'cerrada';
    const supabase = createClient();
    const { error: updErr } = await supabase
      .from('consultations')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', cons.id);

    if (!updErr) {
      setConsultations((prev) =>
        prev.map((c) => (c.id === cons.id ? { ...c, status: nextStatus } : c))
      );
      window.dispatchEvent(new Event('consultations-updated'));
      router.refresh();
    }
  }

  const filteredConsultations = consultations.filter((c) => {
    if (statusFilter !== 'all' && c.status !== statusFilter) return false;
    if (isCoord && teacherFilter !== 'all' && c.teacher_id !== teacherFilter) {
      return false;
    }
    return true;
  });

  const activeCons =
    filteredConsultations.find((c) => c.id === selectedId) ??
    filteredConsultations[0] ??
    null;

  const activeMessages = activeCons
    ? messages.filter((m) => m.consultation_id === activeCons.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Consultas</h1>
          <p className="text-sm text-slate-600 mt-1">
            {isStudent
              ? assignedTeacher
                ? `Canal privado de consultas con tu profesor/a asignado/a: ${assignedTeacher.full_name}.`
                : 'Canal privado de consultas con tu profesor/a asignado/a.'
              : isTeacher
                ? 'Consultas privadas enviadas por tus alumnos asignados.'
                : 'Supervisión de consultas entre alumnos y profesores de la cohorte.'}
          </p>
        </div>

        {isStudent && assignedTeacher && (
          <button
            type="button"
            onClick={() => setShowNewForm((s) => !s)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" />
            Nueva consulta
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {isStudent && !assignedTeacher && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 flex items-center gap-3">
          <UserCheck className="w-5 h-5 text-amber-700 shrink-0" />
          <span>
            Todavía no tenés un profesor/a asignado/a. Cuando Coordinación te
            asigne un profesor, vas a poder enviarle consultas desde acá.
          </span>
        </div>
      )}

      {isStudent && showNewForm && assignedTeacher && (
        <form
          onSubmit={handleCreateConsultation}
          className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
        >
          <h2 className="font-semibold text-slate-900">
            Nueva consulta para Prof. {assignedTeacher.full_name}
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Asunto <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Ej: Duda sobre la consigna de la Unidad 2"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mensaje <span className="text-red-500">*</span>
            </label>
            <textarea
              required
              rows={4}
              value={firstMessage}
              onChange={(e) => setFirstMessage(e.target.value)}
              placeholder="Escribí tu consulta con el mayor detalle posible..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              <Send className="w-4 h-4" />
              Enviar consulta
            </button>
          </div>
        </form>
      )}

      {/* Filters for Teacher / Coordinacion */}
      {(isTeacher || isCoord) && (
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: 'Todas' },
              { id: 'abierta', label: 'Pendientes' },
              { id: 'respondida', label: 'Respondidas' },
              { id: 'cerrada', label: 'Cerradas' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                statusFilter === f.id
                  ? 'border-blue-600 bg-blue-50 text-blue-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}

          {isCoord && teachers.length > 0 && (
            <select
              value={teacherFilter}
              onChange={(e) => setTeacherFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 ml-auto"
            >
              <option value="all">Todos los profesores</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  Prof. {t.full_name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Main 2-column layout */}
      {filteredConsultations.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500 space-y-2">
          <HelpCircle className="w-7 h-7 text-slate-300 mx-auto" />
          <p>No hay consultas registradas con los filtros actuales.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* List */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs divide-y divide-slate-100">
            {filteredConsultations.map((c) => {
              const badge = STATUS_BADGES[c.status];
              const isSelected = activeCons?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span
                      suppressHydrationWarning
                      className="text-[11px] text-slate-400"
                    >
                      {new Date(c.updated_at).toLocaleDateString('es-AR')}
                    </span>
                  </div>
                  <p className="font-semibold text-sm text-slate-900 line-clamp-1">
                    {c.subject}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {isStudent
                      ? `Prof. ${c.teacher?.full_name ?? ''}`
                      : isTeacher
                        ? `Alumno: ${c.student?.full_name ?? ''}`
                        : `${c.student?.full_name ?? ''} → Prof. ${c.teacher?.full_name ?? ''}`}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Active Thread */}
          {activeCons && (
            <section className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
              <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <MessageCircle className="w-4 h-4 text-blue-600" />
                    <h2 className="font-bold text-slate-900">
                      {activeCons.subject}
                    </h2>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${STATUS_BADGES[activeCons.status].className}`}
                    >
                      {STATUS_BADGES[activeCons.status].label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Alumno: <strong>{activeCons.student?.full_name}</strong> ·
                    Profesor: <strong>{activeCons.teacher?.full_name}</strong>
                  </p>
                </div>

                {isTeacher && (
                  <button
                    type="button"
                    onClick={() => handleToggleClose(activeCons)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer self-start sm:self-center"
                  >
                    {activeCons.status === 'cerrada' ? (
                      <>
                        <Clock className="w-3.5 h-3.5" />
                        Reabrir consulta
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Cerrar consulta
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="p-6 space-y-4 max-h-[460px] overflow-y-auto bg-slate-50/50">
                {activeMessages.map((msg) => {
                  const isMine = msg.sender_id === profile.id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        isMine ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-2xs ${
                          isMine
                            ? 'bg-blue-600 text-white'
                            : 'bg-white border border-slate-200 text-slate-800'
                        }`}
                      >
                        <p
                          className={`text-[11px] font-semibold mb-1 ${
                            isMine ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          {msg.sender?.full_name ?? 'Usuario'}
                        </p>
                        <p className="whitespace-pre-line leading-relaxed">
                          {msg.body}
                        </p>
                      </div>
                      <span
                        suppressHydrationWarning
                        className="text-[10px] text-slate-400 mt-1 px-1"
                      >
                        {new Date(msg.created_at).toLocaleDateString('es-AR', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  );
                })}
              </div>

              {isCoord ? (
                <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 text-xs text-slate-500 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  Vista de supervisión (solo lectura para Coordinación).
                </div>
              ) : activeCons.status === 'cerrada' ? (
                <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 text-xs text-slate-500">
                  Esta consulta fue marcada como cerrada.
                </div>
              ) : (
                <form
                  onSubmit={handleSendReply}
                  className="p-4 border-t border-slate-100 flex gap-2"
                >
                  <input
                    type="text"
                    required
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Escribí una respuesta..."
                    className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold px-4 py-2 text-sm cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    Enviar
                  </button>
                </form>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
