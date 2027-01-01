'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type { Course, Profile } from '@/types/database';
import {
  ArrowRight,
  BookPlus,
  Check,
  Copy,
  GraduationCap,
  Layers,
  Loader2,
  LogOut,
  UserPlus,
} from 'lucide-react';

const MODALITY_PRESETS = [
  'Virtual (Sincrónico + Asincrónico)',
  'Virtual Asincrónico',
  'Presencial',
  'Híbrido',
] as const;

export function HomeCoursePortal({
  initialCourses,
  profile,
}: {
  initialCourses: Course[];
  profile: Profile | null;
}) {
  const router = useRouter();
  const isCoord = profile?.role === 'coordinacion';

  const [courses, setCourses] = useState<Course[]>(initialCourses);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [modality, setModality] = useState<string>(MODALITY_PRESETS[0]);
  const [edition, setEdition] = useState('2027');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  function selectCourseAndGo(courseId: string) {
    document.cookie = `campus_course_id=${encodeURIComponent(courseId)}; path=/; max-age=2592000; samesite=lax`;
    document.cookie = `campus_cohort_id=; path=/; max-age=0; samesite=lax`;

    if (profile) {
      router.push('/campus');
      router.refresh();
    } else {
      router.push(`/login?course=${encodeURIComponent(courseId)}`);
    }
  }

  async function handleCopyLink(key: string, path: string) {
    const fullUrl = `${window.location.origin}${path}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const supabase = createClient();
    const { data, error: insertErr } = await supabase
      .from('courses')
      .insert({
        title: title.trim(),
        code: code.trim(),
        modality: modality.trim() || 'Virtual',
        edition: edition.trim() || '2027',
        description: description.trim() || null,
        is_active: true,
      })
      .select('*')
      .single<Course>();

    if (insertErr) {
      setError(insertErr.message);
      setSaving(false);
      return;
    }

    setCourses((prev) => [...prev, data]);
    setTitle('');
    setCode('');
    setDescription('');
    setShowCreate(false);
    setSaving(false);
  }

  async function handleToggleActive(course: Course) {
    const supabase = createClient();
    const { error: updErr } = await supabase
      .from('courses')
      .update({ is_active: !course.is_active })
      .eq('id', course.id);

    if (!updErr) {
      setCourses((prev) =>
        prev.map((c) =>
          c.id === course.id ? { ...c, is_active: !c.is_active } : c
        )
      );
    }
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.refresh();
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 min-h-16 py-2 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <img
              src="/logo-ceci.png"
              alt="CECI San Juan"
              className="h-9 sm:h-14 w-auto object-contain shrink-0"
            />
            <div className="border-l border-slate-200 pl-2 sm:pl-3 min-w-0">
              <span className="font-bold text-slate-900 text-xs sm:text-base block leading-tight truncate">
                Sistema de Gestión de Cursos
              </span>
              <span className="text-[11px] sm:text-xs text-slate-500 block truncate">
                Campus Virtual
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {profile ? (
              <>
                <div className="hidden sm:block text-right">
                  <p className="text-sm font-medium text-slate-900 leading-tight">
                    {profile.full_name}
                  </p>
                  <p className="text-xs text-slate-500 capitalize">
                    {profile.role === 'coordinacion'
                      ? 'Coordinación'
                      : profile.role === 'profesor'
                        ? 'Profesor/a'
                        : 'Alumno/a'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  title="Cerrar sesión"
                  className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                >
                  <LogOut className="w-5 h-5" />
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="px-2.5 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
                >
                  Ingresar
                </Link>
                <Link
                  href="/inscripcion"
                  className="px-3 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors whitespace-nowrap"
                >
                  Inscribirme
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        {/* Intro */}
        <section className="rounded-3xl bg-gradient-to-br from-blue-700 via-blue-600 to-indigo-700 text-white p-8 sm:p-10 shadow-lg">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight mb-2">
                Elegí el curso para ingresar o gestionar
              </h1>
              <p className="text-blue-100 text-sm sm:text-base leading-relaxed">
                Cada curso cuenta con sus propias cohortes, materiales,
                asistencias, evaluaciones, encuestas e informes independientes.
              </p>
            </div>

            {isCoord && (
              <button
                type="button"
                onClick={() => setShowCreate((s) => !s)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white text-blue-700 font-semibold text-sm hover:bg-blue-50 shadow-md transition-colors cursor-pointer self-start md:self-center shrink-0"
              >
                <BookPlus className="w-4 h-4" />
                Nuevo Curso
              </button>
            )}
          </div>
        </section>

        {/* Create Course Form (Coordinacion only) */}
        {isCoord && showCreate && (
          <form
            onSubmit={handleCreateCourse}
            className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
          >
            <h2 className="font-bold text-slate-900 text-lg">
              Crear nuevo curso
            </h2>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nombre del curso <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej: Análisis de Datos con Python"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Código corto <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Ej: DATA-PY"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Modalidad <span className="text-red-500">*</span>
                </label>
                <select
                  value={modality}
                  onChange={(e) => setModality(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                >
                  {MODALITY_PRESETS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Edición / Año
                </label>
                <input
                  type="text"
                  value={edition}
                  onChange={(e) => setEdition(e.target.value)}
                  placeholder="2027"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Descripción (opcional)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Breve descripción del curso..."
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
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Guardar Curso
              </button>
            </div>
          </form>
        )}

        {/* Courses Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-slate-900">
              Cursos disponibles
            </h2>
            <span className="text-xs font-medium text-slate-500">
              {courses.length} {courses.length === 1 ? 'curso' : 'cursos'}
            </span>
          </div>

          {courses.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              Todavía no hay cursos activos disponibles.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {courses.map((course) => {
                const enrollPath = `/inscripcion?course=${course.id}`;
                const loginPath = `/login?course=${course.id}`;

                return (
                  <article
                    key={course.id}
                    className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700">
                            <Layers className="w-3.5 h-3.5" />
                            {course.code}
                          </span>
                          <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                            {course.modality ?? 'Virtual'}
                          </span>
                        </div>

                        {isCoord && (
                          <button
                            type="button"
                            onClick={() => handleToggleActive(course)}
                            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full cursor-pointer shrink-0 ${
                              course.is_active
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {course.is_active ? 'Activo' : 'Inactivo'}
                          </button>
                        )}
                      </div>

                      <h3 className="text-xl font-bold text-slate-900">
                        {course.title}
                      </h3>

                      {course.description && (
                        <p className="text-sm text-slate-600 leading-relaxed">
                          {course.description}
                        </p>
                      )}
                    </div>

                    <div className="space-y-3 pt-4 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => selectCourseAndGo(course.id)}
                          className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 px-4 text-sm transition-colors cursor-pointer"
                        >
                          {isCoord ? 'Gestionar curso' : 'Ingresar al curso'}
                          <ArrowRight className="w-4 h-4" />
                        </button>

                        {course.is_active && (
                          <Link
                            href={enrollPath}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold py-2.5 px-4 text-sm transition-colors"
                          >
                            <UserPlus className="w-4 h-4" />
                            Inscribirme
                          </Link>
                        )}
                      </div>

                      {isCoord && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyLink(`enroll-${course.id}`, enrollPath)
                            }
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-blue-700 bg-slate-100 hover:bg-blue-50 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                          >
                            {copiedKey === `enroll-${course.id}` ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                Link de inscripción copiado
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Copiar link inscripción (Alumnos)
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleCopyLink(`login-${course.id}`, loginPath)
                            }
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-blue-700 bg-slate-100 hover:bg-blue-50 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                          >
                            {copiedKey === `login-${course.id}` ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                Link de acceso copiado
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Copiar link acceso (Profesores/Alumnos)
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
