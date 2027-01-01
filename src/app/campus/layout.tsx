import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { CampusShell } from '@/components/CampusShell';
import { getCampusLayoutContext } from '@/lib/campus-data';

async function AuthenticatedCampus({
  children,
}: {
  children: React.ReactNode;
}) {
  const {
    profile,
    course,
    cohort,
    availableCohorts,
    notifications,
    pendingConsultationsCount,
  } = await getCampusLayoutContext();

  if (profile.must_change_password) {
    redirect('/cambiar-contrasena');
  }

  return (
    <CampusShell
      profile={profile}
      course={course}
      cohort={cohort}
      availableCohorts={availableCohorts}
      notifications={notifications}
      pendingConsultationsCount={pendingConsultationsCount}
    >
      {children}
    </CampusShell>
  );
}

export default function CampusLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Cargando Campus...
        </div>
      }
    >
      <AuthenticatedCampus>{children}</AuthenticatedCampus>
    </Suspense>
  );
}
