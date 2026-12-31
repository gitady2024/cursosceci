'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { postBoardActivity } from '@/lib/announcements';
import type {
  Course,
  CourseModule,
  Profile,
  Resource,
} from '@/types/database';
import {
  BellRing,
  BookOpen,
  Calendar,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';

export function ClassworkManager({
  profile,
  course,
  cohortId = null,
  initialModules,
  resources,
}: {
  profile: Profile;
  course: Course | null;
  cohortId?: string | null;
  initialModules: CourseModule[];
  resources: Resource[];
}) {
  const isCoord = profile.role === 'coordinacion';
  const canCreate = isCoord || profile.role === 'profesor';
  const [modules, setModules] = useState<CourseModule[]>(initialModules);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [classDate, setClassDate] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [notifyStudents, setNotifyStudents] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notifiedId, setNotifiedId] = useState<string | null>(null);

  async function handleCreateModule(e: React.FormEvent) {
    e.preventDefault();
    if (!course) return;
    setSaving(true);

    const supabase = createClient();
    const { data, error } = await supabase
      .from('modules')
      .insert({
        course_id: course.id,
        cohort_id: cohortId,
        title: title.trim(),
        description: description.trim() || null,
        order_index: modules.length + 1,
        class_date: classDate ? new Date(classDate).toISOString() : null,
        meeting_url: meetingUrl.trim() || null,
        created_by: profile.id,
      })
      .select('*')
      .single<CourseModule>();

    if (!error && data) {
      if (notifyStudents && data.class_date) {
        const formatted = new Date(data.class_date).toLocaleDateString('es-AR', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });
        await supabase.rpc('notify_course_students', {
          p_course_id: course.id,
          p_type: 'class_date',
          p_title: `Nueva clase programada: ${data.title}`,
          p_message: `Fecha confirmada: ${formatted}. Revisá los materiales en Trabajo de clase.`,
          p_link_url: '/campus/clases',
        });
      }

      await postBoardActivity(supabase, {
        courseId: course.id,
        cohortId,
        authorId: profile.id,
        title: `Nueva actividad / clase: ${data.title}`,
        body: data.class_date
          ? `Se programó "${data.title}" para el ${new Date(data.class_date).toLocaleDateString('es-AR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}. Revisala en Trabajo de clase.`
          : `Se agregó "${data.title}" en Trabajo de clase.${data.description ? ` ${data.description}` : ''}`,
        category: 'clase',
      });

      setModules((prev) => [...prev, data]);
      setTitle('');
      setDescription('');
      setClassDate('');
      setMeetingUrl('');
      setShowForm(false);
    }
    setSaving(false);
  }

  async function handleNotifyClassDate(mod: CourseModule) {
    if (!course) return;
    const supabase = createClient();
    const formatted = mod.class_date
      ? new Date(mod.class_date).toLocaleDateString('es-AR', {
          weekday: 'long',
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Próximamente';

    await supabase.rpc('notify_course_students', {
      p_course_id: course.id,
      p_type: 'class_date',
      p_title: `Recordatorio de clase: ${mod.title}`,
      p_message: `Fecha y horario: ${formatted}.`,
      p_link_url: '/campus/clases',
    });

    await postBoardActivity(supabase, {
      courseId: course.id,
      cohortId,
      authorId: profile.id,
      title: `Recordatorio de clase: ${mod.title}`,
      body: `Fecha y horario: ${formatted}.`,
      category: 'clase',
    });

    setNotifiedId(mod.id);
    setTimeout(() => setNotifiedId(null), 3000);
  }

  async function handleDeleteModule(id: string) {
    const supabase = createClient();
    const { error } = await supabase.from('modules').delete().eq('id', id);
    if (!error) {
      setModules((prev) => prev.filter((m) => m.id !== id));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Trabajo de clase y Módulos
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Cronograma de clases, fechas y materiales organizados por módulo.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" />
            Nuevo módulo / clase
          </button>
        )}
      </div>

      {canCreate && showForm && (
        <form
          onSubmit={handleCreateModule}
          className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
        >
          <h2 className="font-semibold text-slate-900">
            Crear módulo o clase
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Título del módulo / clase
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej: Módulo 1 — Fundamentos de IA Generativa"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Fecha y hora de la clase (opcional)
              </label>
              <input
                type="datetime-local"
                min="2024-01-01T00:00"
                max="2099-12-31T23:59"
                value={classDate}
                onChange={(e) => setClassDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Enlace de la clase en vivo (Meet / Zoom)
              </label>
              <input
                type="url"
                value={meetingUrl}
                onChange={(e) => setMeetingUrl(e.target.value)}
                placeholder="https://meet.google.com/..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Descripción
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Temas a tratar en esta clase..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyStudents}
                onChange={(e) => setNotifyStudents(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              Avisar fecha de clase a los alumnos
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Guardar módulo
              </button>
            </div>
          </div>
        </form>
      )}

      {modules.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
          Todavía no hay módulos cargados en el curso.
        </div>
      ) : (
        <div className="space-y-4">
          {modules.map((mod) => {
            const modResources = resources.filter((r) => r.module_id === mod.id);

            return (
              <div
                key={mod.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs"
              >
                <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-blue-600" />
                      <h2 className="font-bold text-slate-900 text-lg">
                        {mod.title}
                      </h2>
                    </div>
                    {mod.description && (
                      <p className="text-sm text-slate-600 mt-1">
                        {mod.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 mt-2.5 text-xs">
                      {mod.class_date && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 font-medium">
                          <Calendar className="w-3.5 h-3.5" />
                          {new Date(mod.class_date).toLocaleDateString('es-AR', {
                            weekday: 'short',
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                      {mod.meeting_url && (
                        <a
                          href={mod.meeting_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100"
                        >
                          Unirse a la clase
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>

                  {canCreate && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleNotifyClassDate(mod)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-medium cursor-pointer"
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        {notifiedId === mod.id
                          ? '¡Aviso enviado!'
                          : 'Avisar fecha'}
                      </button>

                      {(isCoord || mod.created_by === profile.id) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteModule(mod.id)}
                          title="Eliminar módulo"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="p-5 bg-slate-50/50">
                  {modResources.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Sin recursos asignados a este módulo todavía.{' '}
                      <Link
                        href="/campus/recursos"
                        className="text-blue-600 hover:underline font-medium"
                      >
                        Ver repositorio completo
                      </Link>
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {modResources.map((res) => (
                        <Link
                          key={res.id}
                          href="/campus/recursos"
                          className="flex items-center gap-3 p-3 rounded-xl bg-white border border-slate-200 hover:border-blue-300 transition-colors"
                        >
                          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                            {res.resource_type === 'link' ? (
                              <Link2 className="w-4 h-4" />
                            ) : (
                              <FileText className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {res.title}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {res.author_role === 'coordinacion'
                                ? 'Coordinación'
                                : res.profiles?.full_name ?? 'Profesor'}
                            </p>
                          </div>
                        </Link>
                      ))}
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
}
