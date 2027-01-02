'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  QrCode,
  Send,
  Upload,
  X,
  XCircle,
} from 'lucide-react';

interface StudentEligibility {
  studentId: string;
  fullName: string;
  email: string;
  dni: string;
  class1: boolean;
  class2: boolean;
  examPassed: boolean;
  surveyCompleted: boolean;
  eligible: boolean;
  alreadyIssued: boolean;
  driveFileUrl: string | null;
  emailSent: boolean;
  issuedAt: string | null;
}

export function CertificatesModal({
  open,
  onClose,
  cohortId,
  cohortName,
  courseId,
}: {
  open: boolean;
  onClose: () => void;
  cohortId: string | null;
  cohortName: string | null;
  courseId: string | null;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [students, setStudents] = useState<StudentEligibility[]>([]);
  const [workspaceConfigured, setWorkspaceConfigured] = useState(true);

  const [templateUrl, setTemplateUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [textTemplate, setTextTemplate] = useState(
    '<<Nombre Completo>> , DNI <<DNI>>'
  );
  const [textYPercent, setTextYPercent] = useState(44.5);
  const [fontSize, setFontSize] = useState(19);
  const [textColor, setTextColor] = useState('#5b84b1');
  const [coverPlaceholder, setCoverPlaceholder] = useState(true);
  const [isDraggingPreview, setIsDraggingPreview] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateSavedMsg, setTemplateSavedMsg] = useState<string | null>(null);

  const [includeAlreadyIssued, setIncludeAlreadyIssued] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [issueSummary, setIssueSummary] = useState<{
    folderName: string;
    folderUrl: string | null;
    issuedCount: number;
    emailsSent: number;
  } | null>(null);

  useEffect(() => {
    if (!open || !cohortId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setIssueSummary(null);
    setTemplateSavedMsg(null);

    fetch(`/api/admin/certificates?cohortId=${encodeURIComponent(cohortId)}`)
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (cancelled) return;
        if (!ok) {
          setError(d.error ?? 'No se pudieron cargar los datos.');
          setLoading(false);
          return;
        }
        setStudents(d.students ?? []);
        setWorkspaceConfigured(Boolean(d.workspaceConfigured));
        setTemplateUrl(d.templateUrl ?? null);
        if (d.template) {
          setTextTemplate(
            d.template.text_template ?? '<<Nombre Completo>> , DNI <<DNI>>'
          );
          setTextYPercent(Number(d.template.text_y_percent ?? 44.5));
          setFontSize(Number(d.template.font_size ?? 19));
          setTextColor(d.template.text_color ?? '#5b84b1');
          setCoverPlaceholder(Boolean(d.template.cover_placeholder ?? true));
        }
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Error de red al cargar certificados.');
          setLoading(false);
        }
      });

    function updatePositionFromPointer(
    e: React.PointerEvent<HTMLDivElement>
  ) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.height) return;
    const rawPct = ((e.clientY - rect.top) / rect.height) * 100;
    const clamped = Math.round(Math.min(88, Math.max(12, rawPct)) * 2) / 2;
    setTextYPercent(clamped);
  }

  return () => {
      cancelled = true;
    };
  }, [open, cohortId]);

  if (!open) return null;

  const previewImageSrc = localPreviewUrl ?? templateUrl;
  const sampleStudent = students[0];
  const sampleText = textTemplate
    .replace(
      /<<\s*nombre\s+completo\s*>>/gi,
      sampleStudent?.fullName || 'Juan Pérez'
    )
    .replace(
      /<<\s*nombre\s+del\s+alumno\s*>>/gi,
      sampleStudent?.fullName || 'Juan Pérez'
    )
    .replace(/<<\s*dni\s*>>/gi, sampleStudent?.dni || '35123456');

  const eligiblePending = students.filter(
    (s) => s.eligible && !s.alreadyIssued
  );
  const alreadyIssuedCount = students.filter((s) => s.alreadyIssued).length;
  const incompleteCount = students.filter((s) => !s.eligible).length;
  const targetsCount = includeAlreadyIssued
    ? students.filter((s) => s.eligible).length
    : eligiblePending.length;

  async function handleSaveTemplate() {
    if (!cohortId || !courseId) return;
    setSavingTemplate(true);
    setError(null);
    setTemplateSavedMsg(null);

    try {
      const fd = new FormData();
      fd.append('cohortId', cohortId);
      fd.append('courseId', courseId);
      fd.append('textTemplate', textTemplate);
      fd.append('textYPercent', String(textYPercent));
      fd.append('fontSize', String(fontSize));
      fd.append('textColor', textColor);
      fd.append('coverPlaceholder', String(coverPlaceholder));
      if (selectedFile) {
        fd.append('file', selectedFile);
      }

      const res = await fetch('/api/admin/certificates', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'No se pudo guardar el modelo.');
      } else {
        setTemplateUrl(data.templateUrl ?? templateUrl);
        setSelectedFile(null);
        setTemplateSavedMsg('Modelo de certificado guardado correctamente.');
      }
    } catch {
      setError('Error de red al guardar el modelo.');
    } finally {
      setSavingTemplate(false);
    }
  }

  async function handleIssueCertificates() {
    if (!cohortId) return;
    setIssuing(true);
    setError(null);
    setIssueSummary(null);

    try {
      const res = await fetch('/api/admin/certificates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'issue_certificates',
          cohortId,
          includeAlreadyIssued,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Error emitiendo certificados.');
      } else {
        setIssueSummary({
          folderName: data.folderName,
          folderUrl: data.folderUrl,
          issuedCount: data.issuedCount,
          emailsSent: data.emailsSent,
        });
        // Reload list
        const refreshRes = await fetch(
          `/api/admin/certificates?cohortId=${encodeURIComponent(cohortId)}`
        );
        if (refreshRes.ok) {
          const refreshed = await refreshRes.json();
          setStudents(refreshed.students ?? []);
        }
      }
    } catch {
      setError('Error de red al generar y enviar certificados.');
    } finally {
      setIssuing(false);
    }
  }

  function updatePositionFromPointer(
    e: React.PointerEvent<HTMLDivElement>
  ) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.height) return;
    const rawPct = ((e.clientY - rect.top) / rect.height) * 100;
    const clamped = Math.round(Math.min(88, Math.max(12, rawPct)) * 2) / 2;
    setTextYPercent(clamped);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-base">
                Certificados — {cohortName ?? 'Cohorte'}
              </h2>
              <p className="text-xs text-slate-500">
                Verifica 2 asistencias, evaluación aprobada y encuesta; genera
                PDF, guarda en Drive y envía por email.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {!workspaceConfigured && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-800">
              Google Workspace no está configurado en el servidor. Podés cargar
              el modelo y verificar requisitos, pero para subir a Drive y enviar
              emails se requieren las credenciales de Google Workspace.
            </div>
          )}

          {issueSummary && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-emerald-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <p className="font-semibold text-sm">
                    Certificados procesados
                  </p>
                  <p className="mt-0.5">
                    PDFs guardados en Drive (
                    <strong>{issueSummary.folderName}</strong>):{' '}
                    <strong>{issueSummary.issuedCount}</strong> · Emails
                    enviados: <strong>{issueSummary.emailsSent}</strong>
                  </p>
                </div>
              </div>
              {issueSummary.folderUrl && (
                <a
                  href={issueSummary.folderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-2 text-xs font-semibold shrink-0"
                >
                  Abrir carpeta en Drive
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Verificando requisitos de alumnos...
            </div>
          ) : (
            <>
              {/* Paso 1: Modelo de Certificado */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      1. Modelo de certificado
                    </h3>
                    <p className="text-xs text-slate-500">
                      Subí la imagen base (PNG/JPG). Etiquetas disponibles:{' '}
                      <code>{'<<Nombre Completo>>'}</code> y{' '}
                      <code>{'<<DNI>>'}</code>.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    {previewImageSrc ? 'Cambiar imagen' : 'Subir modelo PNG/JPG'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(e) => {
                        const f = e.target.files?.[0] ?? null;
                        setSelectedFile(f);
                        if (f) {
                          setLocalPreviewUrl(URL.createObjectURL(f));
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                {previewImageSrc ? (
                  <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-4 items-start">
                    <div className="space-y-1.5">
                      <div
                        onPointerDown={(e) => {
                          setIsDraggingPreview(true);
                          e.currentTarget.setPointerCapture(e.pointerId);
                          updatePositionFromPointer(e);
                        }}
                        onPointerMove={(e) => {
                          if (isDraggingPreview) {
                            updatePositionFromPointer(e);
                          }
                        }}
                        onPointerUp={() => setIsDraggingPreview(false)}
                        onPointerCancel={() => setIsDraggingPreview(false)}
                        className="relative w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 select-none cursor-ns-resize touch-none"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={previewImageSrc}
                          alt="Vista previa del certificado"
                          draggable={false}
                          className="w-full h-auto block pointer-events-none"
                        />
                        <div
                          style={{
                            top: `${textYPercent}%`,
                            color: textColor,
                            fontSize: `${Math.max(10, Math.round(fontSize * 0.65))}px`,
                          }}
                          className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-[78%] text-center font-bold whitespace-nowrap overflow-hidden text-ellipsis px-2 py-0.5 pointer-events-none ${
                            coverPlaceholder ? 'bg-white' : ''
                          }`}
                        >
                          {sampleText}
                        </div>
                        <div
                          style={{
                            left: '88.55%',
                            top: '70%',
                            width: '8.08%',
                            height: '13.81%',
                          }}
                          title="Ubicación del código QR de validación en el PDF final"
                          className="absolute rounded border border-dashed border-slate-400 bg-white/90 flex flex-col items-center justify-center gap-0.5 text-slate-600 pointer-events-none shadow-xs"
                        >
                          <QrCode className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-700" />
                          <span className="text-[7px] sm:text-[8px] font-bold leading-none">
                            QR
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Hacé clic o arrastrá verticalmente sobre la imagen para
                        ubicar el texto justo sobre la línea. Se genera y guarda
                        en formato <strong>PDF</strong>.
                      </p>
                    </div>

                    <div className="space-y-3 text-xs">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Texto dinámico
                        </label>
                        <input
                          type="text"
                          value={textTemplate}
                          onChange={(e) => setTextTemplate(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="font-medium text-slate-700">
                            Posición vertical: {textYPercent}%
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setTextYPercent((y) =>
                                  Math.max(12, Math.round((y - 0.5) * 2) / 2)
                                )
                              }
                              className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-medium cursor-pointer"
                            >
                              ↑ Subir
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setTextYPercent((y) =>
                                  Math.min(88, Math.round((y + 0.5) * 2) / 2)
                                )
                              }
                              className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-medium cursor-pointer"
                            >
                              ↓ Bajar
                            </button>
                          </div>
                        </div>
                        <input
                          type="range"
                          min={12}
                          max={88}
                          step={0.5}
                          value={textYPercent}
                          onChange={(e) =>
                            setTextYPercent(Number(e.target.value))
                          }
                          className="w-full accent-blue-600 cursor-pointer"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            Tamaño (pt)
                          </label>
                          <input
                            type="number"
                            min={10}
                            max={48}
                            value={fontSize}
                            onChange={(e) =>
                              setFontSize(Number(e.target.value))
                            }
                            className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            Color
                          </label>
                          <input
                            type="color"
                            value={textColor}
                            onChange={(e) => setTextColor(e.target.value)}
                            className="w-full h-8 rounded-lg border border-slate-300 p-0.5 cursor-pointer"
                          />
                        </div>
                      </div>

                      <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={coverPlaceholder}
                          onChange={(e) =>
                            setCoverPlaceholder(e.target.checked)
                          }
                          className="rounded border-slate-300"
                        />
                        Cubrir texto de muestra impreso en la imagen
                      </label>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={savingTemplate}
                          onClick={handleSaveTemplate}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white px-3.5 py-2 font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {savingTemplate && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          )}
                          Guardar modelo
                        </button>
                        {templateSavedMsg && (
                          <span className="text-emerald-700 font-medium">
                            {templateSavedMsg}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border-2 border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
                    <ImageIcon className="w-6 h-6 text-slate-400" />
                    <span>
                      Todavía no hay una imagen modelo cargada para esta cohorte.
                    </span>
                  </div>
                )}
              </div>

              {/* Paso 2: Alumnos elegibles */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    2. Verificación de requisitos ({students.length} alumnos)
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                      Elegibles pendientes: {eligiblePending.length}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 font-semibold">
                      Ya emitidos: {alreadyIssuedCount}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
                      Incompletos: {incompleteCount}
                    </span>
                  </div>
                </div>

                {alreadyIssuedCount > 0 && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeAlreadyIssued}
                      onChange={(e) =>
                        setIncludeAlreadyIssued(e.target.checked)
                      }
                      className="rounded border-slate-300"
                    />
                    Incluir alumnos que ya recibieron certificado (reemitir)
                  </label>
                )}

                <div className="max-h-64 overflow-x-auto overflow-y-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="px-3 py-2">Alumno</th>
                        <th className="px-3 py-2 text-center">Clase 1</th>
                        <th className="px-3 py-2 text-center">Clase 2</th>
                        <th className="px-3 py-2 text-center">Evaluación</th>
                        <th className="px-3 py-2 text-center">Encuesta</th>
                        <th className="px-3 py-2">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {students.map((s) => (
                        <tr key={s.studentId}>
                          <td className="px-3 py-2">
                            <p className="font-medium text-slate-900">
                              {s.fullName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {s.dni ? `DNI ${s.dni} · ` : ''}
                              {s.email}
                            </p>
                          </td>
                          {[
                            s.class1,
                            s.class2,
                            s.examPassed,
                            s.surveyCompleted,
                          ].map((ok, idx) => (
                            <td key={idx} className="px-3 py-2 text-center">
                              {ok ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 inline" />
                              ) : (
                                <XCircle className="w-4 h-4 text-slate-300 inline" />
                              )}
                            </td>
                          ))}
                          <td className="px-3 py-2">
                            {s.alreadyIssued ? (
                              <span className="inline-flex items-center gap-1 text-blue-700 font-semibold">
                                Emitido
                                {s.driveFileUrl && (
                                  <a
                                    href={s.driveFileUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="underline"
                                  >
                                    (Drive)
                                  </a>
                                )}
                              </span>
                            ) : s.eligible ? (
                              <span className="text-emerald-700 font-semibold">
                                Listo para emitir
                              </span>
                            ) : (
                              <span className="text-slate-400">
                                Requisitos pendientes
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="px-4 sm:px-6 py-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs text-slate-500 truncate">
            Carpeta Drive: <strong>Certificados {cohortName ?? ''}</strong>
          </span>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cerrar
            </button>
            <button
              type="button"
              disabled={
                issuing ||
                targetsCount === 0 ||
                !previewImageSrc ||
                !workspaceConfigured
              }
              onClick={handleIssueCertificates}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {issuing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              Generar y enviar certificados ({targetsCount})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
