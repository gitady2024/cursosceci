'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  GraduationCap,
  KeyRound,
  Loader2,
  Plus,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { PASSWORD_RULE_TEXT, validatePassword } from '@/lib/password';
import type { TeacherScheduleSlot } from '@/types/database';

const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const SCHEDULES = [
  '10:00 a 12:00 hs.',
  '14:00 a 16:00 hs.',
  '18:00 a 20:00 hs.',
];

interface VerifiedInvite {
  code: string;
  courseTitle: string | null;
  cohortName: string | null;
}

export default function RegistroProfesorPage() {
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState<VerifiedInvite | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [dni, setDni] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [slots, setSlots] = useState<TeacherScheduleSlot[]>([
    { day: 'Lunes', schedule: '18:00 a 20:00 hs.' },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState<{ instant: boolean } | null>(null);

  async function verifyCode(rawCode: string) {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) {
      setCodeError('Ingresá tu código de invitación.');
      setVerified(null);
      return;
    }

    setVerifying(true);
    setCodeError(null);
    try {
      const res = await fetch(
        `/api/teacher-register?code=${encodeURIComponent(clean)}`
      );
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setVerified(null);
        setCodeError(
          data.error ?? 'Código inválido, ya utilizado o revocado.'
        );
      } else {
        setCode(data.code);
        setVerified({
          code: data.code,
          courseTitle: data.courseTitle ?? null,
          cohortName: data.cohortName ?? null,
        });
      }
    } catch {
      setCodeError('No se pudo verificar el código. Intentá nuevamente.');
    } finally {
      setVerifying(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlCode = params.get('code');
    if (urlCode) {
      const clean = urlCode.trim().toUpperCase();
      setCode(clean);
      verifyCode(clean);
    }
  }, []);

  function addSlot() {
    setSlots((prev) => [
      ...prev,
      { day: 'Miércoles', schedule: '18:00 a 20:00 hs.' },
    ]);
  }

  function updateSlot(
    index: number,
    field: 'day' | 'schedule',
    value: string
  ) {
    setSlots((prev) =>
      prev.map((slot, i) => (i === index ? { ...slot, [field]: value } : slot))
    );
  }

  function removeSlot(index: number) {
    setSlots((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!verified) {
      setSubmitError('Primero verificá un código de invitación válido.');
      return;
    }

    const pwdErr = validatePassword(password);
    if (pwdErr) {
      setSubmitError(pwdErr);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const res = await fetch('/api/teacher-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: verified.code,
          fullName,
          dni,
          email,
          phone,
          password,
          teachingSchedule: slots,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error ?? 'No se pudo completar el registro.');
        return;
      }
      setDone({ instant: Boolean(data.instant) });
    } catch {
      setSubmitError('Error de conexión al registrar tu cuenta.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <img
              src="/logo-ceci.png"
              alt="CECI San Juan"
              className="h-12 sm:h-13 w-auto object-contain shrink-0"
            />
            <div className="border-l border-slate-200 pl-2.5">
              <span className="font-bold text-slate-900 text-sm sm:text-base block leading-tight">
                Alta de Profesores
              </span>
              <span className="text-xs text-slate-500 block">
                Campus Virtual · Registro por invitación
              </span>
            </div>
          </Link>
          <Link
            href="/login"
            className="text-xs sm:text-sm font-medium text-indigo-600 hover:text-indigo-700"
          >
            Ya tengo cuenta →
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 sm:px-6 py-8">
        {done ? (
          <div className="bg-white rounded-2xl border border-emerald-200 p-8 text-center shadow-xs space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              ¡Cuenta de profesor creada!
            </h1>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              {done.instant
                ? 'Tu cuenta ya quedó habilitada con rol Profesor/a. Ya podés iniciar sesión en el Campus.'
                : 'Te enviamos un correo de confirmación. Confirmá tu email desde tu bandeja de entrada y luego iniciá sesión.'}
            </p>
            <div className="pt-2">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-5 py-2.5 transition-colors"
              >
                Ir a Iniciar Sesión
              </Link>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Registro para Docentes Invitados
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Ingresá el código único que te envió Coordinación para habilitar
                tu cuenta de profesor.
              </p>
            </div>

            {/* Step 1: Invite Code */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Código de invitación (un solo uso)
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value.toUpperCase());
                      if (verified) setVerified(null);
                      if (codeError) setCodeError(null);
                    }}
                    placeholder="PROF-XXXX-YYYY"
                    className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => verifyCode(code)}
                  disabled={verifying || !code.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 transition-colors cursor-pointer"
                >
                  {verifying ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UserCheck className="w-4 h-4" />
                  )}
                  Verificar
                </button>
              </div>

              {codeError && (
                <p className="text-xs font-medium text-red-600">{codeError}</p>
              )}

              {verified && (
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Código válido
                    {verified.courseTitle ? ` · ${verified.courseTitle}` : ''}
                    {verified.cohortName ? ` (${verified.cohortName})` : ''}
                  </span>
                </div>
              )}
            </div>

            {/* Step 2: Teacher Form */}
            {verified && (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nombre y Apellido
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ej. María González"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      DNI (solo números)
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      value={dni}
                      onChange={(e) => setDni(e.target.value.replace(/\D/g, ''))}
                      placeholder="Ej. 30123456"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Teléfono (solo números)
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      value={phone}
                      onChange={(e) =>
                        setPhone(e.target.value.replace(/\D/g, ''))
                      }
                      placeholder="Ej. 2645123456"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Correo electrónico
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tu-correo@ejemplo.com"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Elegí tu contraseña
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 8 caracteres"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      {PASSWORD_RULE_TEXT}
                    </p>
                  </div>
                </div>

                {/* Teaching schedule */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700">
                      Días y horarios disponibles para dar clases
                    </label>
                    <button
                      type="button"
                      onClick={addSlot}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Agregar horario
                    </button>
                  </div>

                  <div className="space-y-2">
                    {slots.map((slot, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <select
                          value={slot.day}
                          onChange={(e) =>
                            updateSlot(idx, 'day', e.target.value)
                          }
                          className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          {DAYS.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                        <select
                          value={slot.schedule}
                          onChange={(e) =>
                            updateSlot(idx, 'schedule', e.target.value)
                          }
                          className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          {SCHEDULES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        {slots.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSlot(idx)}
                            className="p-2 text-slate-400 hover:text-red-600 cursor-pointer"
                            title="Quitar horario"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {submitError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
                    {submitError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold py-2.5 transition-colors cursor-pointer"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Completar Registro de Profesor
                </button>
              </form>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
