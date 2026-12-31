'use client';

import { useEffect, useState } from 'react';
import {
  Ban,
  Check,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  Plus,
} from 'lucide-react';
import type { TeacherInvite } from '@/types/database';

export function TeacherInvitesPanel({
  courseId,
  cohortId,
}: {
  courseId: string | null;
  cohortId: string | null;
}) {
  const [invites, setInvites] = useState<TeacherInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [count, setCount] = useState(30);
  const [label, setLabel] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function loadInvites() {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/teacher-invites');
      const data = await res.json();
      if (res.ok) {
        setInvites(data.invites ?? []);
      } else {
        setError(data.error ?? 'No se pudieron cargar los códigos.');
      }
    } catch {
      setError('Error de red al cargar códigos.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadInvites();
  }, []);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/teacher-invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          count,
          courseId,
          cohortId,
          label: label.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'No se pudieron generar los códigos.');
        return;
      }
      setInvites((prev) => [...(data.invites ?? []), ...prev]);
      setLabel('');
    } catch {
      setError('Error de red al generar códigos.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleRevoke(id: string) {
    try {
      const res = await fetch(
        `/api/admin/teacher-invites?id=${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setInvites((prev) =>
          prev.map((inv) =>
            inv.id === id
              ? { ...inv, revoked_at: new Date().toISOString() }
              : inv
          )
        );
      }
    } catch {
      // Ignore network errors on revoke
    }
  }

  function copyText(key: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
  }

  const availableInvites = invites.filter(
    (i) => !i.used_at && !i.revoked_at
  );

  function copyAllAvailable() {
    if (availableInvites.length === 0) return;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    const lines = availableInvites.map(
      (i) => `${i.code}  →  ${origin}/registro-profesor?code=${i.code}`
    );
    copyText('all', lines.join('\n'));
  }

  return (
    <div className="bg-white rounded-2xl border border-indigo-200 p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-indigo-600" />
            Códigos de invitación para Profesores (un solo uso)
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Generá códigos individuales para que cada profesor elegido cree su
            cuenta en{' '}
            <span className="font-mono text-indigo-700">/registro-profesor</span>.
          </p>
        </div>

        {availableInvites.length > 0 && (
          <button
            type="button"
            onClick={copyAllAvailable}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold px-3 py-2 transition-colors cursor-pointer self-start"
          >
            {copiedId === 'all' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                ¡{availableInvites.length} links copiados!
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copiar {availableInvites.length} disponibles
              </>
            )}
          </button>
        )}
      </div>

      <form
        onSubmit={handleGenerate}
        className="flex flex-wrap items-end gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5"
      >
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Cantidad de códigos
          </label>
          <input
            type="number"
            min={1}
            max={100}
            value={count}
            onChange={(e) => setCount(Number(e.target.value) || 1)}
            className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex-1 min-w-[180px]">
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Etiqueta opcional (ej. Cohorte 1)
          </label>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Ej. Docentes EsencIA"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <button
          type="submit"
          disabled={generating}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 transition-colors cursor-pointer"
        >
          {generating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Plus className="w-3.5 h-3.5" />
          )}
          Generar códigos
        </button>
      </form>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-6 text-center text-xs text-slate-500">
          Cargando códigos...
        </div>
      ) : invites.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500">
          Todavía no generaste códigos de invitación para profesores.
        </div>
      ) : (
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
          {invites.map((inv) => {
            const isUsed = Boolean(inv.used_at);
            const isRevoked = Boolean(inv.revoked_at);
            const origin =
              typeof window !== 'undefined' ? window.location.origin : '';
            const inviteUrl = `${origin}/registro-profesor?code=${inv.code}`;

            return (
              <div
                key={inv.id}
                className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono font-semibold text-slate-900">
                    {inv.code}
                  </span>
                  {inv.label && (
                    <span className="text-slate-500 truncate max-w-[160px]">
                      {inv.label}
                    </span>
                  )}
                  {isUsed ? (
                    <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 text-[11px] font-medium">
                      Usado{inv.used_by_email ? ` · ${inv.used_by_email}` : ''}
                    </span>
                  ) : isRevoked ? (
                    <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 text-slate-500 px-2 py-0.5 text-[11px] font-medium">
                      Revocado
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 px-2 py-0.5 text-[11px] font-medium">
                      Disponible
                    </span>
                  )}
                </div>

                {!isUsed && !isRevoked && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyText(`code-${inv.id}`, inv.code)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 hover:bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 cursor-pointer"
                      title="Copiar solo el código"
                    >
                      {copiedId === `code-${inv.id}` ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      Código
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText(`link-${inv.id}`, inviteUrl)}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-2 py-1 text-[11px] font-medium text-indigo-700 cursor-pointer"
                      title="Copiar link directo con el código"
                    >
                      {copiedId === `link-${inv.id}` ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Link2 className="w-3 h-3" />
                      )}
                      Link
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRevoke(inv.id)}
                      className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Revocar código"
                    >
                      <Ban className="w-3.5 h-3.5" />
                    </button>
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
