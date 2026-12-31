'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { PASSWORD_RULE_TEXT, validatePassword } from '@/lib/password';
import {
  ArrowLeft,
  CheckCircle2,
  GraduationCap,
  KeyRound,
  Loader2,
  Mail,
} from 'lucide-react';

export default function RecuperarContrasenaPage() {
  const router = useRouter();
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);

  // Request reset link state
  const [email, setEmail] = useState('');
  const [emailSent, setEmailSent] = useState(false);

  // Set new password state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordUpdated, setPasswordUpdated] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || session) {
        setHasRecoverySession(true);
      }
      setCheckingSession(false);
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setHasRecoverySession(true);
      }
      setCheckingSession(false);
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('error') === 'enlace_invalido') {
      setError(
        'El enlace de recuperación expiró o no es válido. Solicitá uno nuevo.'
      );
    }

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: `${window.location.origin}/auth/callback?next=/recuperar-contrasena`,
        }
      );

      if (resetErr) {
        setError(resetErr.message);
        setLoading(false);
        return;
      }

      setEmailSent(true);
    } catch {
      setError('No se pudo enviar el correo de recuperación.');
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const pwdError = validatePassword(newPassword);
    if (pwdError) {
      setError(pwdError);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateErr) {
        setError(updateErr.message);
        setLoading(false);
        return;
      }

      setPasswordUpdated(true);
      setTimeout(() => {
        router.push('/campus');
        router.refresh();
      }, 1500);
    } catch {
      setError('No se pudo actualizar la contraseña.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-center items-center bg-slate-50 px-4 py-12">
      <Link href="/" className="flex items-center gap-3 mb-8">
        <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
          <GraduationCap className="w-6 h-6" />
        </div>
        <div>
          <span className="font-bold text-slate-900 text-lg block leading-tight">
            Cursos Inteligencia Artificial
          </span>
          <span className="text-xs text-slate-500">
            Alfabetización en IA · EsencIA
          </span>
        </div>
      </Link>

      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
        {checkingSession ? (
          <div className="py-8 flex flex-col items-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
            Verificando enlace...
          </div>
        ) : passwordUpdated ? (
          <div className="text-center space-y-3 py-4">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              ¡Contraseña actualizada!
            </h1>
            <p className="text-sm text-slate-600">
              Redirigiendo al Campus...
            </p>
          </div>
        ) : hasRecoverySession ? (
          <>
            <h1 className="text-2xl font-bold text-slate-900 mb-1">
              Nueva contraseña
            </h1>
            <p className="text-sm text-slate-600 mb-6">{PASSWORD_RULE_TEXT}</p>

            {error && (
              <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleUpdatePassword} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Nueva contraseña
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Ej: Esencia2027"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Confirmar nueva contraseña
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repetí la contraseña"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold py-2.5 px-4 text-sm transition-colors cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                Guardar nueva contraseña
              </button>
            </form>
          </>
        ) : emailSent ? (
          <div className="text-center space-y-4 py-2">
            <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center mx-auto">
              <Mail className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              Revisá tu correo
            </h1>
            <p className="text-sm text-slate-600">
              Si existe una cuenta asociada a <strong>{email}</strong>, te
              enviamos un enlace para restablecer tu contraseña.
            </p>
            <Link
              href="/login"
              className="inline-flex items-center justify-center gap-2 w-full rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold py-2.5 px-4 text-sm"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver a Iniciar Sesión
            </Link>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-slate-900 mb-1">
              Recuperar contraseña
            </h1>
            <p className="text-sm text-slate-600 mb-6">
              Ingresá el correo electrónico de tu cuenta y te enviaremos un enlace
              para crear una nueva contraseña.
            </p>

            {error && (
              <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleRequestReset} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold py-2.5 px-4 text-sm transition-colors cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Mail className="w-4 h-4" />
                )}
                Enviar enlace de recuperación
              </button>
            </form>

            <div className="mt-6 pt-6 border-t border-slate-100 text-center text-sm text-slate-600">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 font-semibold text-blue-600 hover:text-blue-700"
              >
                <ArrowLeft className="w-4 h-4" />
                Volver a Iniciar Sesión
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
