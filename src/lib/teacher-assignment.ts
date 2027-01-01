import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import type { TeacherScheduleSlot } from '@/types/database';

export interface TeacherCapacitySlot {
  teacherId: string;
  teacherName: string;
  teachingSchedule: TeacherScheduleSlot[] | null;
  currentCount: number;
  maxStudents: number | null;
}

function normalizeEsText(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function doesTeacherMatchSchedule(
  teachingSchedule: TeacherScheduleSlot[] | null | undefined,
  preferredDay: string | null | undefined,
  preferredSchedule: string | null | undefined
): boolean {
  const day = normalizeEsText(preferredDay);
  const sched = normalizeEsText(preferredSchedule);
  const anyDay = !day || day.includes('cualquiera');
  const anySched = !sched || sched.includes('cualquiera');

  if (anyDay && anySched) {
    return true;
  }

  if (!Array.isArray(teachingSchedule) || teachingSchedule.length === 0) {
    return false;
  }

  return teachingSchedule.some((slot) => {
    const slotDay = normalizeEsText(slot.day);
    const slotSched = normalizeEsText(slot.schedule);
    const dayOk = anyDay || slotDay === day;
    const schedOk =
      anySched ||
      slotSched === sched ||
      (slotSched !== '' && sched.includes(slotSched)) ||
      (sched !== '' && slotSched.includes(sched));
    return dayOk && schedOk;
  });
}

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/**
 * Loads active teachers for a cohort along with their teaching schedule,
 * current assigned student count, and effective capacity cap.
 */
export async function getActiveTeacherCapacities(
  cohortId: string,
  fallbackClient?: SupabaseClient
): Promise<TeacherCapacitySlot[]> {
  const db: SupabaseClient | undefined =
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_URL
      ? createAdminClient()
      : fallbackClient;

  if (!db) {
    throw new Error(
      'Falta SUPABASE_SERVICE_ROLE_KEY en el servidor para consultar cupos.'
    );
  }

  const [{ data: cohortRow }, { data: ctRows }, { data: enrollmentsData }] =
    await Promise.all([
      db
        .from('cohorts')
        .select('id, max_students_per_teacher')
        .eq('id', cohortId)
        .single<{ id: string; max_students_per_teacher: number | null }>(),
      db
        .from('cohort_teachers')
        .select(
          'teacher_id, is_active, max_students, profiles(id, full_name, role, teaching_schedule)'
        )
        .eq('cohort_id', cohortId)
        .eq('is_active', true),
      db
        .from('enrollments')
        .select(
          'user_id, assigned_teacher_id, profiles!enrollments_user_id_fkey(assigned_teacher_id)'
        )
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
      teaching_schedule?: TeacherScheduleSlot[] | null;
    } | null;
    if (!typedProf || typedProf.role !== 'profesor') continue;

    slots.push({
      teacherId: typedProf.id,
      teacherName: typedProf.full_name,
      teachingSchedule: typedProf.teaching_schedule ?? null,
      currentCount: counts.get(typedProf.id) ?? 0,
      maxStudents: (ct.max_students as number | null) ?? cohortCap ?? null,
    });
  }

  return slots;
}

/**
 * Picks a random eligible active teacher matching the student's schedule
 * who still has available capacity, and increments their in-memory count.
 */
export function pickNextTeacherFromSlots(
  slots: TeacherCapacitySlot[],
  preferredDay?: string | null,
  preferredSchedule?: string | null
): TeacherCapacitySlot | null {
  const available = slots.filter(
    (s) =>
      (s.maxStudents === null || s.currentCount < s.maxStudents) &&
      doesTeacherMatchSchedule(
        s.teachingSchedule,
        preferredDay,
        preferredSchedule
      )
  );
  if (available.length === 0) return null;

  const chosen = available[Math.floor(Math.random() * available.length)];
  chosen.currentCount += 1;
  return chosen;
}

/**
 * Assigns pending (or all, when mode === 'all') students in a cohort to active
 * teachers matching their preferred schedule. Teachers are processed in random
 * order, filling each teacher's available capacity before moving to the next.
 */
export async function assignPendingStudentsForCohort(
  db: SupabaseClient,
  cohortId: string,
  mode: 'unassigned_only' | 'all' = 'unassigned_only'
): Promise<{
  assignedCount: number;
  remainingUnassigned: number;
  totalEvaluated: number;
  hasActiveTeachers: boolean;
}> {
  const slots = await getActiveTeacherCapacities(cohortId, db);
  if (slots.length === 0) {
    return {
      assignedCount: 0,
      remainingUnassigned: 0,
      totalEvaluated: 0,
      hasActiveTeachers: false,
    };
  }

  if (mode === 'all') {
    for (const s of slots) s.currentCount = 0;
  }

  const { data: enrollmentsData, error: enrErr } = await db
    .from('enrollments')
    .select(
      'id, user_id, assigned_teacher_id, profiles!enrollments_user_id_fkey(id, assigned_teacher_id, preferred_day, preferred_schedule)'
    )
    .eq('cohort_id', cohortId)
    .eq('role', 'alumno');

  if (enrErr) {
    throw new Error(enrErr.message);
  }

  interface PendingStudent {
    enrollmentId: string;
    userId: string;
    preferredDay: string | null;
    preferredSchedule: string | null;
  }

  const pending: PendingStudent[] = [];
  for (const e of enrollmentsData ?? []) {
    const prof = (
      Array.isArray(e.profiles) ? e.profiles[0] : e.profiles
    ) as {
      assigned_teacher_id?: string | null;
      preferred_day?: string | null;
      preferred_schedule?: string | null;
    } | null;

    const currentTid =
      (e.assigned_teacher_id as string | null) ??
      prof?.assigned_teacher_id ??
      null;

    if (mode === 'all' || !currentTid) {
      pending.push({
        enrollmentId: e.id as string,
        userId: e.user_id as string,
        preferredDay: prof?.preferred_day ?? null,
        preferredSchedule: prof?.preferred_schedule ?? null,
      });
    }
  }

  if (pending.length === 0) {
    return {
      assignedCount: 0,
      remainingUnassigned: 0,
      totalEvaluated: 0,
      hasActiveTeachers: true,
    };
  }

  const shuffledTeachers = shuffleInPlace([...slots]);
  const assignedStudentIds = new Set<string>();
  let assignedCount = 0;

  for (const teacher of shuffledTeachers) {
    if (
      teacher.maxStudents !== null &&
      teacher.currentCount >= teacher.maxStudents
    ) {
      continue;
    }

    for (const st of pending) {
      if (assignedStudentIds.has(st.userId)) continue;
      if (
        teacher.maxStudents !== null &&
        teacher.currentCount >= teacher.maxStudents
      ) {
        break;
      }
      if (
        !doesTeacherMatchSchedule(
          teacher.teachingSchedule,
          st.preferredDay,
          st.preferredSchedule
        )
      ) {
        continue;
      }

      await Promise.all([
        db
          .from('profiles')
          .update({ assigned_teacher_id: teacher.teacherId })
          .eq('id', st.userId),
        db
          .from('enrollments')
          .update({ assigned_teacher_id: teacher.teacherId })
          .eq('id', st.enrollmentId),
      ]);

      teacher.currentCount += 1;
      assignedStudentIds.add(st.userId);
      assignedCount += 1;
    }
  }

  return {
    assignedCount,
    remainingUnassigned: pending.length - assignedCount,
    totalEvaluated: pending.length,
    hasActiveTeachers: true,
  };
}

export function normalizeDniPassword(rawDni: string): string | null {
  const digits = rawDni.replace(/\D/g, '');
  if (digits.length < 6) return null;
  return digits;
}
