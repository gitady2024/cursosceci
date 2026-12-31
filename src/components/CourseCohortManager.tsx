'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type { Cohort, Course } from '@/types/database';
import {
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Layers,
  Loader2,
  Plus,
} from 'lucide-react';

export function CourseCohortManager({
  course,
  initialCohorts,
  activeCohortId,
}: {
  course: Course | null;
  initialCohorts: Cohort[];
  activeCohortId: string | null;
}) {
  const router = useRouter();
  const [cohorts, setCohorts] = useState<Cohort[]>(initialCohorts);

  const [showCohortForm, setShowCohortForm] = useState(false);
  const [cohortName, setCohortName] = useState('');
  const [cohortCode, setCohortCode] = useState('');
  const [cohortStart, setCohortStart] = useState('');
  const [cohortEnd, setCohortEnd] = useState('');
  const [cohortOpenEnroll, setCohortOpenEnroll] = useState(true);
  const [savingCohort, setSavingCohort] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleCopyLink(key: string, path: string) {
    const fullUrl = `${window.location.origin}${path}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  async function handleCreateCohort(e: React.FormEvent) {
    e.preventDefault();
    if (!course) return;

    setSavingCohort(true);
    setError(null);

    const supabase = createClient();
    const { data, error: insertErr } = await supabase
      .from('cohorts')
      .insert({
        course_id: course.id,
        name: cohortName.trim(),
        code: cohortCode.trim().toUpperCase(),
        start_date: cohortStart || null,
        end_date: cohortEnd || null,
        is_active: true,
        is_open_for_enrollment: cohortOpenEnroll,
      })
      .select('*, courses(*)')
      .single<Cohort>();

    if (insertErr) {
      setError(
        insertErr.message.includes('duplicate')
          ? 'Ya existe una cohorte con ese código identificador.'
          : insertErr.message
      );
      setSavingCohort(false);
      return;
    }

    setCohorts((prev) => [...prev, data]);
    setCohortName('');
    setCohortCode('');
    setCohortStart('');
    setCohortEnd('');
    setShowCohortForm(false);
    setSavingCohort(false);
    router.refresh();
  }

  async function handleToggleCohortFlag(
    cohort: Cohort,
    field: 'is_active' | 'is_open_for_enrollment'
  ) {
    const supabase = createClient();
    const nextValue = !cohort[field];
    const { error: updateErr } = await supabase
      .from('cohorts')
      .update({ [field]: nextValue })
      .eq('id', cohort.id);

    if (!updateErr) {
      setCohorts((prev) =>
        prev.map((c) => (c.id === cohort.id ? { ...c, [field]: nextValue } : c))
      );
      router.refresh();
    }
  }

  function handleActivateInCampus(cohortId: string) {
    document.cookie = `campus_cohort_id=${encodeURIComponent(cohortId)}; path=/; max-age=2592000; samesite=lax`;
    router.refresh();
  }

  if (!course) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
        No hay ningún curso seleccionado. Volvé a la portada para elegir uno.
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Cohortes</h1>
          <p className="text-sm text-slate-600 mt-1">
            Administrá las cohortes de <strong>{course.title}</strong> (
            {course.code}).
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowCohortForm((s) => !s);
            setError(null);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer self-start"
        >
          <Plus className="w-4 h-4" />
          Nueva Cohorte
        </button>
      </div>

      {/* Direct invite links for this specific course */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Links de invitación directa a este curso
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() =>
              handleCopyLink('enroll', `/inscripcion?course=${course.id}`)
            }
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:text-blue-700 cursor-pointer"
          >
            {copiedKey === 'enroll' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                Link de inscripción copiado
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copiar link de inscripción (Alumnos)
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              handleCopyLink('login', `/login?course=${course.id}`)
            }
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:text-blue-700 cursor-pointer"
          >
            {copiedKey === 'login' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                Link de acceso copiado
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copiar link de acceso directo (Alumnos y Profesores)
              </>
            )}
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {showCohortForm && (
        <form
          onSubmit={handleCreateCohort}
          className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
        >
          <h2 className="font-semibold text-slate-900">
            Crear nueva cohorte en {course.title}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              type="text"
              required
              value={cohortName}
              onChange={(e) => setCohortName(e.target.value)}
              placeholder="Nombre (ej: 10ma. Cohorte (2027))"
              className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />

            <input
              type="text"
              required
              value={cohortCode}
              onChange={(e) => setCohortCode(e.target.value)}
              placeholder="Código único (ej: ESENCIA-C10)"
              className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm uppercase"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            <div>
              <label className="block text-xs text-slate-500 mb-1">
                Fecha de inicio (opcional)
              </label>
              <input
                type="date"
                value={cohortStart}
                onChange={(e) => setCohortStart(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                Fecha de finalización (opcional)
              </label>
              <input
                type="date"
                value={cohortEnd}
                onChange={(e) => setCohortEnd(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700 pt-4 cursor-pointer">
              <input
                type="checkbox"
                checked={cohortOpenEnroll}
                onChange={(e) => setCohortOpenEnroll(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Abierta a nuevas inscripciones
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCohortForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingCohort}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              {savingCohort && <Loader2 className="w-4 h-4 animate-spin" />}
              Crear Cohorte
            </button>
          </div>
        </form>
      )}

      {/* Listado de cohortes del curso actual */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Layers className="w-5 h-5 text-blue-600" />
            <h2 className="font-bold text-slate-900">{course.title}</h2>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
              {course.code}
            </span>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {cohorts.length} {cohorts.length === 1 ? 'cohorte' : 'cohortes'}
          </span>
        </div>

        {cohorts.length === 0 ? (
          <div className="p-8 text-sm text-slate-500 text-center">
            Este curso todavía no tiene cohortes creadas.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {cohorts.map((ch) => {
              const isSelected = ch.id === activeCohortId;
              return (
                <div
                  key={ch.id}
                  className={`px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    isSelected ? 'bg-blue-50/40' : ''
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900">
                        {ch.name}
                      </span>
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {ch.code}
                      </span>
                      {isSelected && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                          <CheckCircle2 className="w-3 h-3" />
                          Activa en Campus
                        </span>
                      )}
                    </div>
                    {(ch.start_date || ch.end_date) && (
                      <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {ch.start_date ?? 'Sin inicio'} →{' '}
                        {ch.end_date ?? 'Sin fin'}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleCohortFlag(ch, 'is_open_for_enrollment')
                      }
                      className={`text-xs font-medium px-2.5 py-1 rounded-lg border cursor-pointer ${
                        ch.is_open_for_enrollment
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      {ch.is_open_for_enrollment
                        ? 'Inscripción abierta'
                        : 'Inscripción cerrada'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleCohortFlag(ch, 'is_active')}
                      className={`text-xs font-medium px-2.5 py-1 rounded-lg border cursor-pointer ${
                        ch.is_active
                          ? 'border-blue-200 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      {ch.is_active ? 'Activa' : 'Archivada'}
                    </button>

                    {!isSelected && (
                      <button
                        type="button"
                        onClick={() => handleActivateInCampus(ch.id)}
                        className="text-xs font-semibold px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
                      >
                        Administrar en Campus
                      </button>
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
