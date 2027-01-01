import { createAdminClient } from '@/lib/supabase/admin';

export interface TeacherCapacitySlot {
  teacherId: string;
  teacherName: string;
  currentCount: number;
  maxStudents: number | null;
}

/**
 * Loads active teachers for a cohort along with their current assigned
 * student count and effective capacity cap.
 */
export async function getActiveTeacherCapacities(
  cohortId: string,
  fallbackClient?: ReturnType<typeof createAdminClient>
): Promise<TeacherCapacitySlot[]> {
  const admin =
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_URL
      ? createAdminClient()
      : fallbackClient;
  if (!admin) {
    throw new Error(
      'Falta SUPABASE_SERVICE_ROLE_KEY en el servidor para consultar cupos.'
    );
  }

  const [{ data: cohortRow }, { data: ctRows }, { data: enrollmentsData }] =
    await Promise.all([
      admin
        .from('cohorts')
        .select('id, max_students_per_teacher')
        .eq('id', cohortId)
        .single<{ id: string; max_students_per_teacher: number | null }>(),
      admin
        .from('cohort_teachers')
        .select('teacher_id, is_active, max_students, profiles(id, full_name, role)')
        .eq('cohort_id', cohortId)
        .eq('is_active', true),
      admin
        .from('enrollments')
        .select('user_id, assigned_teacher_id, profiles!enrollments_user_id_fkey(assigned_teacher_id)')
        .eq('cohort_id', cohortId)
        .eq('role', 'alumno'),
    ]);

  const cohortCap = cohortRow?.max_students_per_teacher ?? null;

  const counts = new Map<string, number>();
  for (const row of enrollmentsData ?? []) {
    const profileRel = Array.isArray(row.profiles)
      ? row.profiles[0]
      : row.profiles;
    const tid =
      (row.assigned_teacher_id as string | null) ??
      ((profileRel as { assigned_teacher_id?: string | null } | null)
        ?.assigned_teacher_id ?? null);
    if (tid) {
      counts.set(tid, (counts.get(tid) ?? 0) + 1);
    }
  }

  const slots: TeacherCapacitySlot[] = [];
  for (const ct of ctRows ?? []) {
    const prof = Array.isArray(ct.profiles) ? ct.profiles[0] : ct.profiles;
    const typedProf = prof as {
      id: string;
      full_name: string;
      role: string;
    } | null;
    if (!typedProf || typedProf.role !== 'profesor') continue;

    slots.push({
      teacherId: typedProf.id,
      teacherName: typedProf.full_name,
      currentCount: counts.get(typedProf.id) ?? 0,
      maxStudents:
        (ct.max_students as number | null) ?? cohortCap ?? null,
    });
  }

  return slots;
}

/**
 * Picks the next available teacher with the fewest students under cap,
 * and increments their in-memory count so batch assignments stay balanced.
 */
export function pickNextTeacherFromSlots(
  slots: TeacherCapacitySlot[]
): TeacherCapacitySlot | null {
  const available = slots.filter(
    (s) => s.maxStudents === null || s.currentCount < s.maxStudents
  );
  if (available.length === 0) return null;

  available.sort(
    (a, b) =>
      a.currentCount - b.currentCount ||
      a.teacherName.localeCompare(b.teacherName, 'es')
  );

  const chosen = available[0];
  chosen.currentCount += 1;
  return chosen;
}

export function normalizeDniPassword(rawDni: string): string | null {
  const digits = rawDni.replace(/\D/g, '');
  if (digits.length < 6) return null;
  return digits;
}
