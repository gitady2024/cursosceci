import { Suspense } from 'react';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { HomeCoursePortal } from '@/components/HomeCoursePortal';
import type { Course, Profile } from '@/types/database';

async function HomePortalContent() {
  await connection();
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  const [profileResult, coursesResult] = await Promise.all([
    userId
      ? supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .single<Profile>()
      : Promise.resolve({ data: null }),
    supabase
      .from('courses')
      .select('*')
      .order('created_at', { ascending: true })
      .returns<Course[]>(),
  ]);

  const profile = profileResult.data ?? null;
  const allCourses = coursesResult.data ?? [];
  const courses =
    profile?.role === 'coordinacion'
      ? allCourses
      : allCourses.filter((c) => c.is_active);

  return <HomeCoursePortal initialCourses={courses} profile={profile} />;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Cargando portal de cursos...
        </div>
      }
    >
      <HomePortalContent />
    </Suspense>
  );
}
