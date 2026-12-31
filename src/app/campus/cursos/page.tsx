import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { CampusPageFallback } from '@/components/CampusPageFallback';
import { CourseCohortManager } from '@/components/CourseCohortManager';
import { getCampusContext } from '@/lib/campus-data';

async function CohortesContent() {
  const { profile, course, cohort, availableCohorts } =
    await getCampusContext();

  if (profile.role !== 'coordinacion') {
    redirect('/campus');
  }

  return (
    <CourseCohortManager
      course={course}
      initialCohorts={availableCohorts}
      activeCohortId={cohort?.id ?? null}
    />
  );
}

export default function CursosPage() {
  return (
    <Suspense fallback={<CampusPageFallback />}>
      <CohortesContent />
    </Suspense>
  );
}
