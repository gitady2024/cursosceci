'use client';

import { useEffect, useState } from 'react';
import {
  generateSecurePassword,
  PASSWORD_RULE_TEXT,
  validatePassword,
} from '@/lib/password';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';

export interface AdminPasswordTarget {
  id: string;
  fullName: string;
  email: string;
  role: string;
}

export function AdminPasswordModal({
  target,
  onClose,
}: {
  target: AdminPasswordTarget | null;
  onClose: () => void;
}) {
  const [loadingCurrent, setLoadingCurrent] = useState(false);
  const [currentPassword, setCurrentPassword] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [showCurrent, setShowCurrent] = useState(false);
  const [copied, setCopied] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [showNew, setShowNew] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    setLoadingCurrent(true);
    setCurrentPassword(null);
    setUpdatedAt(null);
    setShowCurrent(false);
    setCopied(false);
    setNewPassword('');
    setError(null);
    setResultMsg(null);

    fetch(`/api/admin/user-password?userId=${encodeURIComponent(target.id)}`)
      .then((res) => res.json())
      .then((data: { password?: string | null; updatedAt?: string | null }) => {
        if (!cancelled) {
          setCurrentPassword(data.password ?? null);
          setUpdatedAt(data.updatedAt ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) setCurrentPassword(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingCurrent(false);
      });

    return () => {
      cancelled = true;
    };
  }, [target]);

  if (!target) return null;

  async function handleCopy() {
    if (!currentPassword) return;
    await navigator.clipboard.writeText(currentPassword).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setError(null);
    setResultMsg(null);

    const pwdToSet = newPassword.trim();
    const pwdError = validatePassword(pwdToSet);
    if (pwdError) {
      setError(pwdError);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/admin/user-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: target.id,
          newPassword: pwdToSet,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        password?: string;
        emailSent?: boolean;
        emailError?: string | null;
        error?: string;
      };

      if (!res.ok) {
        setError(data.error ?? 'No se pudo actualizar la contraseña.');
        setSaving(false);
        return;
      }

      setCurrentPassword(data.password ?? pwdToSet);
      setUpdatedAt(new Date().toISOString());
      setNewPassword('');
      setResultMsg(
        data.emailSent
          ? `Clave temporal actualizada y email enviado a ${target.email}.`
          : `Clave temporal actualizada. No se pudo enviar el email${data.emailError ? `: ${data.emailError}` : '.'}`
      );
    } catch {
      setError('Error de red al actualizar la contraseña.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-slate-900 text-sm sm:text-base truncate">
                Clave de {target.fullName}
              </h2>
              <p className="text-xs text-slate-500 truncate">{target.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Verificación de clave actual */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Contraseña actual registrada
              </span>
              {updatedAt && (
                <span className="text-[11px] text-slate-500">
                  Act. {new Date(updatedAt).toLocaleDateString('es-AR')}
                </span>
              )}
            </div>

            {loadingCurrent ? (
              <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Consultando...
              </div>
            ) : currentPassword ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                <span className="font-mono text-sm font-semibold text-slate-900 truncate">
                  {showCurrent ? currentPassword : '••••••••••••'}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowCurrent((v) => !v)}
                    title={showCurrent ? 'Ocultar' : 'Ver contraseña'}
                    className="p-1 rounded text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    {showCurrent ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopy}
                    title="Copiar contraseña"
                    className="p-1 rounded text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    {copied ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                No hay clave registrada aún en la bóveda (el usuario fue creado
                antes de habilitar esta función y todavía no la cambió).
              </p>
            )}
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {resultMsg && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{resultMsg}</span>
            </div>
          )}

          {/* Cambiar por clave temporal + enviar email */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-800">
                Asignar nueva clave temporal
              </label>
              <button
                type="button"
                onClick={() => setNewPassword(generateSecurePassword())}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Generar aleatoria
              </button>
            </div>

            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Ingresá o generá una clave temporal"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 pr-10 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showNew ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              {PASSWORD_RULE_TEXT} Al guardar, se enviará un email automático a{' '}
              <strong>{target.email}</strong> y el usuario deberá cambiarla por
              una propia al ingresar.
            </p>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Cambiar y enviar email
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
