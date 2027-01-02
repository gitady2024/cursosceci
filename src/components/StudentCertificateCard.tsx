'use client';

import { useState } from 'react';
import { Award, CheckCircle2, Download, Loader2, Lock } from 'lucide-react';

export function StudentCertificateCard({
  cohortId,
  studentName,
  initialDownloadedAt,
}: {
  cohortId: string;
  studentName: string;
  initialDownloadedAt: string | null;
}) {
  const [downloadedAt, setDownloadedAt] = useState<string | null>(
    initialDownloadedAt
  );
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDownload() {
    if (downloadedAt) return;
    setDownloading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/student/certificate-download?cohortId=${encodeURIComponent(cohortId)}`
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(data.error ?? 'No se pudo descargar el certificado.');
        setDownloading(false);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Certificado ${studentName}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDownloadedAt(new Date().toISOString());
    } catch {
      setError('Error de red al descargar tu certificado.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-yellow-50 to-white p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
          <Award className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-900">
            Tu Certificado del Curso
          </h2>
          {downloadedAt ? (
            <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>
                Ya utilizaste tu única descarga disponible el{' '}
                {new Date(downloadedAt).toLocaleDateString('es-AR')}.
              </span>
            </p>
          ) : (
            <p className="text-xs text-slate-600 mt-0.5">
              Ya está disponible en PDF. Guardalo en un lugar seguro: por
              disposición de Coordinación solo puede descargarse una vez.
            </p>
          )}
          {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
        </div>
      </div>

      {downloadedAt ? (
        <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-600 shrink-0 self-start sm:self-center">
          <Lock className="w-3.5 h-3.5" />
          Certificado descargado
        </span>
      ) : (
        <button
          type="button"
          disabled={downloading}
          onClick={handleDownload}
          className="inline-flex items-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white px-4 py-2.5 text-xs sm:text-sm font-semibold cursor-pointer shrink-0 self-start sm:self-center"
        >
          {downloading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          Descargar certificado (PDF)
        </button>
      )}
    </div>
  );
}
