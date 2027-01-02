'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type {
  Announcement,
  AnnouncementCategory,
  Course,
  CourseModule,
  Profile,
} from '@/types/database';
import {
  Award,
  BellRing,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  Pin,
  Send,
  Trash2,
} from 'lucide-react';

const CATEGORY_LABELS: Record<
  AnnouncementCategory,
  { label: string; badge: string }
> = {
  general: { label: 'General', badge: 'bg-slate-100 text-slate-700' },
  clase: { label: 'Fecha de clase', badge: 'bg-blue-100 text-blue-700' },
  recurso: { label: 'Nuevo recurso', badge: 'bg-indigo-100 text-indigo-700' },
  examen: { label: 'Examen', badge: 'bg-purple-100 text-purple-700' },
  encuesta: { label: 'Encuesta', badge: 'bg-amber-100 text-amber-700' },
};

export function StreamBoard({
  profile,
  course,
  cohortId = null,
  initialAnnouncements,
  upcomingModules,
  studentCertificate = null,
}: {
  profile: Profile;
  course: Course | null;
  cohortId?: string | null;
  initialAnnouncements: Announcement[];
  upcomingModules: CourseModule[];
  studentCertificate?: {
    issuedAt: string;
    studentDownloadedAt: string | null;
  } | null;
}) {
  const router = useRouter();
  const canPost = profile.role === 'coordinacion' || profile.role === 'profesor';

  const [announcements, setAnnouncements] =
    useState<Announcement[]>(initialAnnouncements);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<AnnouncementCategory>('general');
  const [notifyStudents, setNotifyStudents] = useState(true);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [certDownloadedAt, setCertDownloadedAt] = useState<string | null>(
    studentCertificate?.studentDownloadedAt ?? null
  );
  const [downloadingCert, setDownloadingCert] = useState(false);
  const [certError, setCertError] = useState<string | null>(null);

  async function handleDownloadCertificate() {
    if (!cohortId || certDownloadedAt) return;
    setDownloadingCert(true);
    setCertError(null);
    try {
      const res = await fetch(
        `/api/student/certificate-download?cohortId=${encodeURIComponent(cohortId)}`
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setCertError(data.error ?? 'No se pudo descargar el certificado.');
        setDownloadingCert(false);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Certificado ${profile.full_name}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setCertDownloadedAt(new Date().toISOString());
    } catch {
      setCertError('Error de red al descargar tu certificado.');
    } finally {
      setDownloadingCert(false);
    }
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!course) return;
    setError(null);
    setPosting(true);

    try {
      const supabase = createClient();
      const { data, error: insertErr } = await supabase
        .from('announcements')
        .insert({
          course_id: course.id,
          cohort_id: cohortId,
          author_id: profile.id,
          title: title.trim(),
          body: body.trim(),
          category,
        })
        .select('*, profiles:author_id(id, full_name, role)')
        .single<Announcement>();

      if (insertErr) {
        setError(insertErr.message);
        setPosting(false);
        return;
      }

      if (notifyStudents) {
        const notifType =
          category === 'clase'
            ? 'class_date'
            : category === 'recurso'
              ? 'resource'
              : category === 'examen'
                ? 'exam'
                : category === 'encuesta'
                  ? 'survey'
                  : 'general';

        await supabase.rpc('notify_course_students', {
          p_course_id: course.id,
          p_type: notifType,
          p_title: title.trim(),
          p_message: body.trim().slice(0, 180),
          p_link_url:
            category === 'clase'
              ? '/campus/clases'
              : category === 'recurso'
                ? '/campus/recursos'
                : category === 'examen'
                  ? '/campus/examenes'
                  : category === 'encuesta'
                    ? '/campus/encuestas'
                    : '/campus',
        });
      }

      setAnnouncements((prev) => [data, ...prev]);
      setTitle('');
      setBody('');
      setCategory('general');
      router.refresh();
    } catch {
      setError('No se pudo publicar el aviso.');
    } finally {
      setPosting(false);
    }
  }

  async function handleDelete(id: string) {
    const supabase = createClient();
    const { error: delErr } = await supabase
      .from('announcements')
      .delete()
      .eq('id', id);
    if (!delErr) {
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    }
  }

  return (
    <div className="space-y-6">
      {/* Google Classroom-style Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 text-white p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="min-w-0">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/20 text-xs font-semibold tracking-wide uppercase mb-2">
              {course?.code ?? 'EsencIA'} · Edición {course?.edition ?? '2027'}
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold">
              {course?.title ?? 'Alfabetización en Inteligencia Artificial'}
            </h1>
            <p className="text-blue-100 text-sm mt-1.5 max-w-2xl">
              {course?.description ??
                'Bienvenido/a al Campus Virtual de Cursos Inteligencia Artificial.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:gap-4 shrink-0">
            <div className="flex flex-col items-start sm:items-center gap-1.5">
              <span className="text-[11px] font-medium text-white/90 tracking-wide">
                En convenio con
              </span>
              <div className="bg-white rounded-xl px-3.5 py-2 shadow-xs flex items-center justify-center">
                <img
                  src="/logo-eidos.png"
                  alt="Eidos"
                  className="h-8 sm:h-9 w-auto object-contain"
                />
              </div>
            </div>

            <div className="flex flex-col items-start sm:items-center gap-1.5">
              <span className="text-[11px] font-medium text-white/90 tracking-wide">
                Con el acompañamiento de
              </span>
              <div className="bg-white rounded-xl px-3.5 py-2 shadow-xs flex items-center justify-center">
                <img
                  src="/logo-google-org.png"
                  alt="Google.org"
                  className="h-8 sm:h-9 w-auto object-contain"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Certificado del Alumno (exclusivo rol alumno, descarga única) */}
      {profile.role === 'alumno' && studentCertificate && (
        <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-yellow-50 to-white p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Tu Certificado del Curso
              </h2>
              {certDownloadedAt ? (
                <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>
                    Ya utilizaste tu única descarga disponible el{' '}
                    {new Date(certDownloadedAt).toLocaleDateString('es-AR')}.
                  </span>
                </p>
              ) : (
                <p className="text-xs text-slate-600 mt-0.5">
                  Ya está disponible en PDF. Guardalo en un lugar seguro: por
                  disposición de Coordinación solo puede descargarse una vez.
                </p>
              )}
              {certError && (
                <p className="text-xs text-red-600 mt-1">{certError}</p>
              )}
            </div>
          </div>

          {certDownloadedAt ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-600 shrink-0 self-start sm:self-center">
              <Lock className="w-3.5 h-3.5" />
              Certificado descargado
            </span>
          ) : (
            <button
              type="button"
              disabled={downloadingCert}
              onClick={handleDownloadCertificate}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white px-4 py-2.5 text-xs sm:text-sm font-semibold cursor-pointer shrink-0 self-start sm:self-center"
            >
              {downloadingCert ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              Descargar certificado (PDF)
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Sidebar: Upcoming Classes */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2 text-base mb-4">
              <Calendar className="w-4 h-4 text-blue-600" />
              Próximas fechas de clases
            </h2>

            {upcomingModules.length === 0 ? (
              <p className="text-sm text-slate-500">
                No hay fechas de clases programadas todavía.
              </p>
            ) : (
              <div className="space-y-3">
                {upcomingModules.map((mod) => (
                  <div
                    key={mod.id}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                  >
                    <p className="font-medium text-sm text-slate-900">
                      {mod.title}
                    </p>
                    {mod.class_date && (
                      <p
                        suppressHydrationWarning
                        className="text-xs text-blue-700 font-medium mt-1"
                      >
                        {new Date(mod.class_date).toLocaleDateString('es-AR', {
                          weekday: 'short',
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    )}
                    {mod.meeting_url && (
                      <a
                        href={mod.meeting_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 mt-2"
                      >
                        Ir a la clase
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Main Stream */}
        <section className="lg:col-span-8 space-y-5">
          {canPost && (
            <form
              onSubmit={handlePublish}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3"
            >
              <h2 className="font-semibold text-slate-900 text-sm">
                Publicar anuncio en el Tablón
              </h2>

              {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Título del aviso..."
                  className="sm:col-span-2 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as AnnouncementCategory)
                  }
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="general">General</option>
                  <option value="clase">Fecha de clase</option>
                  <option value="recurso">Nuevo recurso</option>
                  <option value="examen">Examen</option>
                  <option value="encuesta">Encuesta</option>
                </select>
              </div>

              <textarea
                required
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Escribí el mensaje para el curso..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyStudents}
                    onChange={(e) => setNotifyStudents(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <BellRing className="w-3.5 h-3.5 text-amber-600" />
                  Enviar aviso a la campana de todos los alumnos
                </label>

                <button
                  type="submit"
                  disabled={posting}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold px-4 py-2 text-sm cursor-pointer"
                >
                  {posting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  Publicar
                </button>
              </div>
            </form>
          )}

          {announcements.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
              Todavía no hay anuncios publicados en el Tablón.
            </div>
          ) : (
            announcements.map((item) => {
              const cat = CATEGORY_LABELS[item.category];
              const canDelete =
                profile.role === 'coordinacion' ||
                (profile.role === 'profesor' && item.author_id === profile.id);

              return (
                <article
                  key={item.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span
                        className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${cat.badge}`}
                      >
                        {cat.label}
                      </span>
                      {item.is_pinned && (
                        <span className="inline-flex items-center gap-1 text-xs text-amber-700 font-medium">
                          <Pin className="w-3 h-3" /> Fijado
                        </span>
                      )}
                      <span
                        suppressHydrationWarning
                        className="text-xs text-slate-500"
                      >
                        por{' '}
                        <strong className="text-slate-700">
                          {item.profiles?.full_name ?? 'Equipo docente'}
                        </strong>{' '}
                        ·{' '}
                        {new Date(item.created_at).toLocaleDateString('es-AR', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        title="Eliminar anuncio"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <h3 className="font-bold text-slate-900 text-base mt-3">
                    {item.title}
                  </h3>
                  <p className="text-slate-700 text-sm mt-1.5 whitespace-pre-line leading-relaxed">
                    {item.body}
                  </p>
                </article>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
}
