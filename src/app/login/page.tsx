'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type { Course } from '@/types/database';
import { GraduationCap, Loader2, LogIn } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const [courseId, setCourseId] = useState<string | null>(null);
  const [targetCourse, setTargetCourse] = useState<Course | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const cId = params.get('course');
    if (cId) {
      setCourseId(cId);
      const supabase = createClient();
      supabase
        .from('courses')
        .select('*')
        .eq('id', cId)
        .single<Course>()
        .then(({ data }) => {
          if (data) setTargetCourse(data);
        });
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError('Correo o contraseña incorrectos. Verificá tus datos.');
        setLoading(false);
        return;
      }

      if (courseId) {
        document.cookie = `campus_course_id=${encodeURIComponent(courseId)}; path=/; max-age=2592000; samesite=lax`;
        document.cookie = `campus_cohort_id=; path=/; max-age=0; samesite=lax`;
      }

      router.push('/campus');
      router.refresh();
    } catch {
      setError('No se pudo conectar con el servidor. Revisá la configuración.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-center items-center bg-slate-50 px-4 py-12">
      <Link href="/" className="flex items-center gap-3 mb-8 bg-white rounded-2xl border border-slate-200 px-4 py-2.5 shadow-2xs">
        <img
          src="/logo-ceci.png"
          alt="CECI San Juan"
          className="h-10 w-auto object-contain shrink-0"
        />
        <div className="border-l border-slate-200 pl-3">
          <span className="font-bold text-slate-900 text-base block leading-tight">
            Cursos Inteligencia Artificial
          </span>
          <span className="text-xs text-slate-500">
            {targetCourse
              ? `${targetCourse.title} (${targetCourse.code})`
              : 'Campus Virtual'}
          </span>
        </div>
      </Link>

      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
        <h1 className="text-2xl font-bold text-slate-900 mb-1">
          Ingresar al Campus
        </h1>
        <p className="text-sm text-slate-600 mb-6">
          Acceso para Alumnos, Profesores y Coordinación del Curso.
        </p>

        {error && (
          <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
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

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Contraseña
              </label>
              <Link
                href="/recuperar-contrasena"
                className="text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                ¿Olvidaste tu contraseña?
              </Link>
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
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
              <LogIn className="w-4 h-4" />
            )}
            Ingresar al Campus
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-slate-100 text-center text-sm text-slate-600">
          ¿Sos alumno nuevo?{' '}
          <Link
            href={courseId ? `/inscripcion?course=${courseId}` : '/inscripcion'}
            className="font-semibold text-blue-600 hover:text-blue-700"
          >
            Inscribite aquí con acceso inmediato
          </Link>
        </div>
      </div>
    </div>
  );
}
