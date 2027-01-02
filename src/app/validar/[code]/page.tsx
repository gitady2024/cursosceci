import { Suspense } from 'react';
import Link from 'next/link';
import {
  Award,
  Calendar,
  CheckCircle2,
  GraduationCap,
  ShieldAlert,
  User,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { CertificateVerifyForm } from '@/components/CertificateVerifyForm';

interface VerifiedCertificateRow {
  verification_code: string;
  issued_at: string;
  student_name: string;
  student_dni_masked: string | null;
  course_title: string;
  cohort_name: string;
  cohort_code: string;
}

async function ValidarCodigoContent({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const decodedCode = decodeURIComponent(code).trim().toUpperCase();

  const supabase = await createClient();
  const { data } = await supabase
    .rpc('verify_certificate', { p_code: decodedCode })
    .returns<VerifiedCertificateRow[]>();

  const cert = Array.isArray(data) ? data[0] ?? null : null;

  return (
    <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
        {cert ? (
          <>
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <span className="inline-flex items-center rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-xs font-semibold">
                  Certificado Válido
                </span>
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 mt-1">
                  Autenticidad Verificada
                </h1>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-sm">
              <div className="flex items-start gap-2.5">
                <User className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-slate-500">Otorgado a</p>
                  <p className="font-semibold text-slate-900">
                    {cert.student_name}
                  </p>
                  {cert.student_dni_masked && (
                    <p className="text-xs text-slate-500">
                      DNI: {cert.student_dni_masked}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <GraduationCap className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-slate-500">Curso y Cohorte</p>
                  <p className="font-semibold text-slate-900">
                    {cert.course_title}
                  </p>
                  <p className="text-xs text-slate-600">{cert.cohort_name}</p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Calendar className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-slate-500">Fecha de emisión</p>
                  <p className="font-medium text-slate-800">
                    {new Date(cert.issued_at).toLocaleDateString('es-AR', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                    })}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5 pt-2 border-t border-slate-200">
                <Award className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-slate-500">Código de verificación</p>
                  <p className="font-mono text-xs font-semibold text-slate-800">
                    {cert.verification_code}
                  </p>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-red-100 text-red-700 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <span className="inline-flex items-center rounded-full bg-red-100 text-red-800 px-2.5 py-0.5 text-xs font-semibold">
                No encontrado
              </span>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 mt-1">
                No se encontró un certificado válido
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                El código{' '}
                <span className="font-mono font-semibold">{decodedCode}</span>{' '}
                no corresponde a ningún certificado emitido en el sistema.
              </p>
            </div>
          </div>
        )}

        <div className="space-y-2 pt-2 border-t border-slate-100">
          <p className="text-xs font-medium text-slate-500">
            Validar otro código:
          </p>
          <CertificateVerifyForm initialCode={decodedCode} />
        </div>

        <div className="text-center">
          <Link
            href="/"
            className="text-xs font-medium text-slate-500 hover:text-slate-700"
          >
            Volver al inicio
          </Link>
        </div>
      </div>
  );
}

export default function ValidarCodigoPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <main className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <Suspense
        fallback={
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm text-center text-sm text-slate-500">
            Verificando certificado...
          </div>
        }
      >
        <ValidarCodigoContent params={params} />
      </Suspense>
    </main>
  );
}
