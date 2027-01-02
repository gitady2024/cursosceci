'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type { Cohort, Course, Notification, Profile } from '@/types/database';
import { NotificationBell } from './NotificationBell';
import { ChangePasswordModal } from './ChangePasswordModal';
import {
  BookOpen,
  ChevronDown,
  ClipboardCheck,
  FileBarChart2,
  FileSpreadsheet,
  FolderKanban,
  HelpCircle,
  KeyRound,
  Layers,
  LogOut,
  MessageSquare,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

const BASE_NAV_ITEMS = [
  { href: '/campus', label: 'Cartelera', icon: MessageSquare },
  { href: '/campus/clases', label: 'Trabajo de clase', icon: BookOpen },
  { href: '/campus/recursos', label: 'Recursos', icon: FolderKanban },
  { href: '/campus/asistencias', label: 'Asistencias', icon: UserCheck },
  { href: '/campus/examenes', label: 'Exámenes', icon: ClipboardCheck },
  { href: '/campus/encuestas', label: 'Encuestas', icon: FileBarChart2 },
  { href: '/campus/consultas', label: 'Consultas', icon: HelpCircle },
  { href: '/campus/personas', label: 'Usuarios', icon: Users },
];

const ROLE_LABELS: Record<Profile['role'], { label: string; className: string }> = {
  coordinacion: {
    label: 'Coordinación',
    className: 'bg-purple-100 text-purple-800 border-purple-200',
  },
  profesor: {
    label: 'Profesor/a',
    className: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  },
  alumno: {
    label: 'Alumno/a',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
};

export function CampusShell({
  profile,
  course,
  cohort,
  availableCohorts,
  notifications,
  pendingConsultationsCount = 0,
  children,
}: {
  profile: Profile;
  course: Course | null;
  cohort: Cohort | null;
  availableCohorts: Cohort[];
  notifications: Notification[];
  pendingConsultationsCount?: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const roleBadge = ROLE_LABELS[profile.role];
  const isCoord = profile.role === 'coordinacion';
  const [pendingCount, setPendingCount] = useState(pendingConsultationsCount);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [changePwdOpen, setChangePwdOpen] = useState(false);

  useEffect(() => {
    setPendingCount(pendingConsultationsCount);
  }, [pendingConsultationsCount]);

  useEffect(() => {
    if (
      !cohort?.id ||
      (profile.role !== 'profesor' && profile.role !== 'coordinacion')
    ) {
      setPendingCount(0);
      return;
    }

    let cancelled = false;
    const cohortId = cohort.id;

    async function refreshPendingCount() {
      const supabase = createClient();
      let query = supabase
        .from('consultations')
        .select('id', { count: 'exact', head: true })
        .eq('cohort_id', cohortId)
        .eq('status', 'abierta');

      if (profile.role === 'profesor') {
        query = query.eq('teacher_id', profile.id);
      }

      const { count, error } = await query;
      if (!cancelled && !error && typeof count === 'number') {
        setPendingCount(count);
      }
    }

    const handleRefreshEvent = () => {
      refreshPendingCount();
    };

    window.addEventListener('focus', handleRefreshEvent);
    window.addEventListener('consultations-updated', handleRefreshEvent);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', handleRefreshEvent);
      window.removeEventListener('consultations-updated', handleRefreshEvent);
    };
  }, [cohort?.id, profile.id, profile.role]);

  const navItems = isCoord
    ? [
        ...BASE_NAV_ITEMS,
        { href: '/campus/cursos', label: 'Cohortes', icon: Layers },
        { href: '/campus/informes', label: 'Informes', icon: FileSpreadsheet },
      ]
    : BASE_NAV_ITEMS;

  const activeNavItem =
    navItems.find((item) =>
      item.href === '/campus'
        ? pathname === '/campus'
        : pathname.startsWith(item.href)
    ) ?? navItems[0];
  const ActiveIcon = activeNavItem.icon;

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  function handleSelectCohort(nextCohortId: string) {
    document.cookie = `campus_cohort_id=${encodeURIComponent(nextCohortId)}; path=/; max-age=2592000; samesite=lax`;
    router.refresh();
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Top Google Classroom-style Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-16 py-2 flex items-center justify-between gap-2 sm:gap-4">
          <Link href="/campus" className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img
              src="/logo-ceci.png"
              alt="CECI San Juan"
              className="h-11 sm:h-14 w-auto object-contain shrink-0"
            />
            <div className="min-w-0 border-l border-slate-200 pl-2.5 sm:pl-3">
              <span className="font-bold text-slate-900 text-xs sm:text-base block leading-snug line-clamp-2 sm:truncate">
                {course?.title ?? 'Alfabetización en Inteligencia Artificial'}
              </span>
              <span className="hidden md:block text-xs text-slate-500 truncate">
                {course?.code ?? 'EsencIA'}
                {cohort ? ` · ${cohort.name} (${cohort.code})` : ''}
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isCoord && (
              <Link
                href="/"
                className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors"
              >
                ← Cambiar curso
              </Link>
            )}

            {(isCoord || availableCohorts.length > 1) &&
              availableCohorts.length > 0 && (
                <select
                  aria-label="Seleccionar cohorte"
                  value={cohort?.id ?? ''}
                  onChange={(e) => handleSelectCohort(e.target.value)}
                  className="hidden md:block max-w-[230px] rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {availableCohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              )}

            <NotificationBell initialNotifications={notifications} />

            <div className="hidden sm:flex items-center gap-2.5 pl-2 border-l border-slate-200">
              <div className="text-right">
                <p className="text-sm font-medium text-slate-900 leading-tight">
                  {profile.full_name}
                </p>
                <span
                  className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full border ${roleBadge.className}`}
                >
                  {roleBadge.label}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setChangePwdOpen(true)}
              title="Cambiar mi contraseña"
              className="p-2 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              title="Cerrar sesión"
              className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mobile Course / Cohort Bar */}
        {(isCoord || availableCohorts.length > 1) && (
          <div className="md:hidden max-w-7xl mx-auto px-4 pb-2.5 flex items-center gap-2">
            {isCoord && (
              <Link
                href="/"
                className="sm:hidden inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 shrink-0"
              >
                ← Cursos
              </Link>
            )}
            {availableCohorts.length > 0 && (
              <select
                aria-label="Seleccionar cohorte en móvil"
                value={cohort?.id ?? ''}
                onChange={(e) => handleSelectCohort(e.target.value)}
                className="flex-1 min-w-0 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {availableCohorts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Mobile Navigation Menu (2-column grid, no cut-off tabs) */}
        <div className="md:hidden border-t border-slate-100">
          <div className="px-4 py-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMobileNavOpen((o) => !o)}
              className="w-full flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3.5 py-2 text-sm font-semibold text-slate-800 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <ActiveIcon className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="truncate">{activeNavItem.label}</span>
                {pendingCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold">
                    {pendingCount > 99 ? '99+' : pendingCount}
                  </span>
                )}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 shrink-0">
                Menú
                {mobileNavOpen ? (
                  <X className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </span>
            </button>
          </div>

          {mobileNavOpen && (
            <nav className="px-4 pb-3 grid grid-cols-2 gap-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.href === '/campus'
                    ? pathname === '/campus'
                    : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileNavOpen(false)}
                    className={`relative flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                      isActive
                        ? 'border-blue-300 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {item.href === '/campus/consultas' && pendingCount > 0 && (
                      <span className="ml-auto min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                        {pendingCount > 99 ? '99+' : pendingCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          )}
        </div>

        {/* Desktop Classroom Navigation Tabs */}
        <nav className="hidden md:flex max-w-7xl mx-auto px-4 sm:px-6 items-center gap-1 overflow-x-auto no-scrollbar">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === '/campus'
                ? pathname === '/campus'
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                  isActive
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
                {item.href === '/campus/consultas' && pendingCount > 0 && (
                  <span
                    title={`${pendingCount} consulta(s) sin responder`}
                    className="absolute top-1.5 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center leading-none shadow-xs"
                  >
                    {pendingCount > 99 ? '99+' : pendingCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {children}
      </main>

      <ChangePasswordModal
        open={changePwdOpen}
        onClose={() => setChangePwdOpen(false)}
      />
    </div>
  );
}
