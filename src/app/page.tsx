import { Suspense } from 'react';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { HomeCoursePortal } from '@/components/HomeCoursePortal';
import type { Course, Profile } from '@/types/database';

async function HomePortalContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let profile: Profile | null = null;
  if (user) {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single<Profile>();
    profile = data ?? null;
  }

  let coursesQuery = supabase
    .from('courses')
    .select('*')
    .order('created_at', { ascending: true });

  if (profile?.role !== 'coordinacion') {
    coursesQuery = coursesQuery.eq('is_active', true);
  }

  const { data: courses } = await coursesQuery.returns<Course[]>();

  return (
    <HomeCoursePortal initialCourses={courses ?? []} profile={profile} />
  );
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
