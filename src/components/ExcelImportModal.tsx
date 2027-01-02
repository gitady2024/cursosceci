'use client';

import { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { parseTeacherScheduleSlots } from '@/lib/teacher-schedule';

interface ParsedImportRow {
  fullName: string;
  email: string;
  dni: string;
  phone: string;
  department: string;
  locality: string;
  preferredDay: string;
  preferredSchedule: string;
  teacherEmail: string;
  clientError: string | null;
}

interface ImportResultRow {
  fullName: string;
  email: string;
  dni: string;
  initialPassword: string;
  assignedTeacherName: string;
  emailSent: boolean;
  status: 'created' | 'skipped' | 'error';
  message: string;
}

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function pickField(
  normalizedRow: Record<string, string>,
  candidates: string[],
  partialMatch?: (key: string) => boolean
): string {
  for (const key of candidates) {
    if (normalizedRow[key] !== undefined && normalizedRow[key] !== '') {
      return normalizedRow[key].trim();
    }
  }
  if (partialMatch) {
    for (const [key, val] of Object.entries(normalizedRow)) {
      if (val && partialMatch(key)) {
        return val.trim();
      }
    }
  }
  return '';
}

export function ExcelImportModal({
  open,
  onClose,
  role,
  cohortId,
  cohortName,
  onCompleted,
}: {
  open: boolean;
  onClose: () => void;
  role: 'profesor' | 'alumno';
  cohortId: string | null;
  cohortName: string | null;
  onCompleted: () => void;
}) {
  const [rows, setRows] = useState<ParsedImportRow[]>([]);
  const [fileName, setFileName] = useState<string>('');
  const [passwordMode, setPasswordMode] = useState<'dni' | 'random'>('dni');
  const [mustChangeRandom, setMustChangeRandom] = useState(true);
  const [activateInCohort, setActivateInCohort] = useState(false);
  const [autoAssignTeachers, setAutoAssignTeachers] = useState(true);
  const [sendWelcomeEmail, setSendWelcomeEmail] = useState(true);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultData, setResultData] = useState<{
    results: ImportResultRow[];
    summary: { created: number; skipped: number; errors: number };
  } | null>(null);

  if (!open) return null;

  const isTeacherImport = role === 'profesor';

  function handleDownloadTemplate() {
    const sample = isTeacherImport
      ? [
          {
            nombre: 'Ana Gómez',
            email: 'ana.gomez@ejemplo.com',
            dni: '30123456',
            telefono: '2644123456',
            dia: 'Lunes',
            horario: '10:00 a 12:00 hs.',
          },
        ]
      : [
          {
            nombre: 'Carlos Pérez',
            email: 'carlos.perez@ejemplo.com',
            dni: '40123456',
            telefono: '2644987654',
            departamento: 'Capital',
            localidad: 'San Juan',
            dia_preferido: 'Lunes',
            horario_preferido: '10:00 a 12:00 hs.',
            profesor_email: '',
          },
        ];

    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      ws,
      isTeacherImport ? 'Profesores' : 'Alumnos'
    );
    XLSX.writeFile(
      wb,
      isTeacherImport ? 'plantilla_profesores.xlsx' : 'plantilla_alumnos.xlsx'
    );
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setResultData(null);
    setFileName(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        setError('El archivo no contiene hojas.');
        return;
      }

      const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        workbook.Sheets[firstSheet],
        { defval: '' }
      );

      if (rawJson.length === 0) {
        setError('La hoja está vacía.');
        return;
      }

      const parsed: ParsedImportRow[] = rawJson.map((raw) => {
        const norm: Record<string, string> = {};
        for (const [k, v] of Object.entries(raw)) {
          norm[normalizeHeader(k)] = String(v ?? '').trim();
        }

        const fullName = pickField(norm, [
          'nombre',
          'nombreyapellido',
          'apellidoynombre',
          'fullname',
          'alumno',
          'profesor',
        ]);
        const email = pickField(norm, [
          'email',
          'correo',
          'correoelectronico',
          'mail',
        ]).toLowerCase();
        const dni = pickField(norm, ['dni', 'documento', 'nrodocumento']);
        const phone = pickField(norm, ['telefono', 'celular', 'tel', 'phone']);
        const department = pickField(norm, ['departamento', 'depto']);
        const locality = pickField(norm, ['localidad', 'ciudad']);
        const preferredDay = pickField(
          norm,
          [
            'diapreferido',
            'diaelegido',
            'diaeleg',
            'diadisponible',
            'dia',
            'dias',
            'diaclase',
          ],
          (k) => k.startsWith('dia')
        );
        const preferredSchedule = pickField(
          norm,
          [
            'horariopreferido',
            'horarioelegido',
            'horarioeleg',
            'horariodisponible',
            'horario',
            'horarios',
            'franjahoraria',
            'turno',
          ],
          (k) => k.includes('horario') || k.includes('franja')
        );
        const teacherEmail = pickField(norm, [
          'profesoremail',
          'emailprofesor',
          'docenteemail',
        ]).toLowerCase();

        let clientError: string | null = null;
        if (fullName.length < 2) clientError = 'Falta nombre';
        else if (!email.includes('@')) clientError = 'Email inválido';

        return {
          fullName,
          email,
          dni,
          phone,
          department,
          locality,
          preferredDay,
          preferredSchedule,
          teacherEmail,
          clientError,
        };
      });

      setRows(parsed);
    } catch {
      setError('No se pudo leer el archivo Excel. Verificá el formato.');
    }
  }

  function validateRowForMode(r: ParsedImportRow): string | null {
    if (r.clientError) return r.clientError;
    if (passwordMode === 'dni') {
      const digits = r.dni.replace(/\D/g, '');
      if (digits.length < 6) {
        return 'DNI de al menos 6 dígitos requerido para clave';
      }
    }
    return null;
  }

  const validRows = rows.filter((r) => !validateRowForMode(r));

  async function handleImport() {
    if (validRows.length === 0) return;
    setImporting(true);
    setError(null);

    try {
      const res = await fetch('/api/admin/import-users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role,
          cohortId,
          passwordMode,
          mustChangePassword:
            passwordMode === 'dni' ? true : mustChangeRandom,
          activateInCohort,
          autoAssignTeachers,
          sendWelcomeEmail,
          rows: validRows.map((r) => ({
            fullName: r.fullName,
            email: r.email,
            dni: r.dni,
            phone: r.phone,
            department: r.department,
            locality: r.locality,
            preferredDay: r.preferredDay,
            preferredSchedule: r.preferredSchedule,
            teacherEmail: r.teacherEmail,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'No se pudo completar la importación.');
        setImporting(false);
        return;
      }

      setResultData(data);
      onCompleted();
    } catch {
      setError('Error de red al importar.');
    } finally {
      setImporting(false);
    }
  }

  function handleDownloadResults() {
    if (!resultData) return;
    const sheetRows = resultData.results.map((r) => ({
      Nombre: r.fullName,
      Email: r.email,
      DNI: r.dni,
      'Contraseña inicial': r.initialPassword || '—',
      ...(isTeacherImport
        ? {}
        : { 'Profesor asignado': r.assignedTeacherName || 'Sin asignar' }),
      'Email enviado': r.emailSent ? 'Sí' : 'No',
      Estado:
        r.status === 'created'
          ? 'Creado'
          : r.status === 'skipped'
            ? 'Omitido'
            : 'Error',
      Detalle: r.message,
    }));

    const ws = XLSX.utils.json_to_sheet(sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Resultado');
    XLSX.writeFile(
      wb,
      isTeacherImport
        ? 'resultado_importacion_profesores.xlsx'
        : 'resultado_importacion_alumnos.xlsx'
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-base">
                {isTeacherImport
                  ? 'Importar profesores vía Excel'
                  : 'Importar alumnos vía Excel'}
              </h2>
              <p className="text-xs text-slate-500">
                {cohortName
                  ? `Cohorte destino: ${cohortName}`
                  : 'Sin cohorte seleccionada'}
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

        <div className="p-6 overflow-y-auto space-y-5">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {resultData ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="text-sm text-emerald-900">
                    <p className="font-semibold">Importación finalizada</p>
                    <p className="text-xs text-emerald-800 mt-0.5">
                      Creados: <strong>{resultData.summary.created}</strong> ·
                      Omitidos: <strong>{resultData.summary.skipped}</strong> ·
                      Errores: <strong>{resultData.summary.errors}</strong>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadResults}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold px-3.5 py-2 cursor-pointer shrink-0"
                >
                  <Download className="w-4 h-4" />
                  Descargar Excel resultado
                </button>
              </div>

              <div className="max-h-64 overflow-x-auto overflow-y-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Nombre</th>
                      <th className="px-3 py-2">Email</th>
                      <th className="px-3 py-2">Estado</th>
                      <th className="px-3 py-2">Detalle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {resultData.results.map((r, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {r.fullName}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{r.email}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              r.status === 'created'
                                ? 'bg-emerald-100 text-emerald-800'
                                : r.status === 'skipped'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {r.status === 'created'
                              ? 'Creado'
                              : r.status === 'skipped'
                                ? 'Omitido'
                                : 'Error'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-500">
                          {r.message}
                          {r.assignedTeacherName
                            ? ` · Prof. ${r.assignedTeacherName}`
                            : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div className="text-xs text-slate-600">
                  <p className="font-semibold text-slate-800">
                    1. Descargá la plantilla o prepará tu Excel
                  </p>
                  <p className="mt-0.5">
                    Columnas:{' '}
                    {isTeacherImport
                      ? 'nombre, email, dni, telefono, dia, horario'
                      : 'nombre, email, dni, telefono, departamento, localidad, dia_preferido, horario_preferido, profesor_email'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descargar plantilla
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  2. Seleccionar archivo (.xlsx, .xls, .csv)
                </label>
                <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 hover:border-blue-400 bg-slate-50/70 px-4 py-5 text-xs text-slate-600 cursor-pointer transition">
                  <Upload className="w-4 h-4 text-blue-600" />
                  <span>
                    {fileName
                      ? `Archivo cargado: ${fileName} (${rows.length} filas)`
                      : 'Hacé clic para elegir un archivo Excel'}
                  </span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                <p className="text-xs font-semibold text-slate-800">
                  3. Opciones de contraseña y asignación
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label
                    className={`rounded-xl border p-3 text-xs cursor-pointer transition ${
                      passwordMode === 'dni'
                        ? 'border-blue-600 bg-blue-50/60'
                        : 'border-slate-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="pwdMode"
                      checked={passwordMode === 'dni'}
                      onChange={() => setPasswordMode('dni')}
                      className="mr-2"
                    />
                    <span className="font-semibold text-slate-900">
                      Generar contraseña con DNI
                    </span>
                    <p className="text-[11px] text-slate-500 mt-1 ml-5">
                      Usa el DNI limpio como clave inicial y obliga al usuario a
                      crear una nueva al ingresar.
                    </p>
                  </label>

                  <label
                    className={`rounded-xl border p-3 text-xs cursor-pointer transition ${
                      passwordMode === 'random'
                        ? 'border-blue-600 bg-blue-50/60'
                        : 'border-slate-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="pwdMode"
                      checked={passwordMode === 'random'}
                      onChange={() => setPasswordMode('random')}
                      className="mr-2"
                    />
                    <span className="font-semibold text-slate-900">
                      Contraseña aleatoria segura
                    </span>
                    <p className="text-[11px] text-slate-500 mt-1 ml-5">
                      Genera una clave única por fila (descargable en el Excel
                      resultado).
                    </p>
                  </label>
                </div>

                {passwordMode === 'random' && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 pt-1">
                    <input
                      type="checkbox"
                      checked={mustChangeRandom}
                      onChange={(e) => setMustChangeRandom(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Obligar a cambiar la contraseña en el primer ingreso
                  </label>
                )}

                {isTeacherImport && cohortId && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 pt-1">
                    <input
                      type="checkbox"
                      checked={activateInCohort}
                      onChange={(e) => setActivateInCohort(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Activar automáticamente a estos profesores en{' '}
                    <strong>{cohortName}</strong>
                  </label>
                )}

                {!isTeacherImport && cohortId && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 pt-1">
                    <input
                      type="checkbox"
                      checked={autoAssignTeachers}
                      onChange={(e) => setAutoAssignTeachers(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Asignar profesor automáticamente según horario y cupo
                    máximo
                  </label>
                )}

                <label className="flex items-center gap-2 text-xs text-slate-700 pt-1">
                  <input
                    type="checkbox"
                    checked={sendWelcomeEmail}
                    onChange={(e) => setSendWelcomeEmail(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Enviar email con instrucciones de ingreso y cambio de
                  contraseña
                </label>
              </div>

              {rows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      Vista previa ({validRows.length} válidas de {rows.length})
                    </span>
                    {rows.length - validRows.length > 0 && (
                      <span className="text-amber-700 font-medium">
                        {rows.length - validRows.length} filas con error se
                        omitirán
                      </span>
                    )}
                  </div>
                  <div className="max-h-48 overflow-x-auto overflow-y-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Nombre</th>
                          <th className="px-3 py-2">Email</th>
                          <th className="px-3 py-2">DNI</th>
                          {isTeacherImport && (
                            <th className="px-3 py-2">Horario</th>
                          )}
                          <th className="px-3 py-2">Validación</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rows.slice(0, 20).map((r, i) => {
                          const rowErr = validateRowForMode(r);
                          const teacherSlots = isTeacherImport
                            ? parseTeacherScheduleSlots(
                                r.preferredDay,
                                r.preferredSchedule
                              )
                            : [];
                          return (
                            <tr key={i}>
                              <td className="px-3 py-1.5 font-medium text-slate-900">
                                {r.fullName || '—'}
                              </td>
                              <td className="px-3 py-1.5 text-slate-600">
                                {r.email || '—'}
                              </td>
                              <td className="px-3 py-1.5 text-slate-600">
                                {r.dni || '—'}
                              </td>
                              {isTeacherImport && (
                                <td className="px-3 py-1.5 text-slate-600">
                                  {teacherSlots.length > 0
                                    ? teacherSlots
                                        .map((s) => `${s.day} ${s.schedule}`)
                                        .join(' · ')
                                    : 'Sin horario'}
                                </td>
                              )}
                              <td className="px-3 py-1.5">
                                {rowErr ? (
                                  <span className="text-red-600 font-medium">
                                    {rowErr}
                                  </span>
                                ) : (
                                  <span className="text-emerald-700 font-medium">
                                    Lista
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {resultData ? 'Cerrar' : 'Cancelar'}
          </button>
          {!resultData && (
            <button
              type="button"
              disabled={importing || validRows.length === 0}
              onClick={handleImport}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Importar {validRows.length}{' '}
              {isTeacherImport ? 'profesores' : 'alumnos'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
