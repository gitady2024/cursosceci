import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { CertificateVerifyForm } from '@/components/CertificateVerifyForm';

export default function ValidarCertificadoPage() {
  return (
    <main className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              Validación de Certificados
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Campus CECI · Alfabetización en Inteligencia Artificial
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">
          Ingresá el código impreso en el certificado (o escaneá su código QR)
          para verificar su autenticidad.
        </p>

        <CertificateVerifyForm />

        <div className="pt-2 border-t border-slate-100 text-center">
          <Link
            href="/"
            className="text-xs font-medium text-slate-500 hover:text-slate-700"
          >
            Volver al inicio
          </Link>
        </div>
      </div>
    </main>
  );
}
