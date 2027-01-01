import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  getActiveTeacherCapacities,
  pickNextTeacherFromSlots,
} from '@/lib/teacher-assignment';

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const { data: caller } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single<{ role: string }>();

    if (caller?.role !== 'coordinacion') {
      return NextResponse.json({ error: 'Solo Coordinación' }, { status: 403 });
    }

    const body = (await request.json()) as {
      cohortId?: string;
      mode?: 'unassigned_only' | 'all';
    };

    const cohortId = body.cohortId;
    if (!cohortId) {
      return NextResponse.json(
        { error: 'Falta seleccionar una cohorte.' },
        { status: 400 }
      );
    }

    const db =
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.NEXT_PUBLIC_SUPABASE_URL
        ? createAdminClient()
        : supabase;
    const slots = await getActiveTeacherCapacities(
      cohortId,
      db as unknown as ReturnType<typeof createAdminClient>
    );

    if (slots.length === 0) {
      return NextResponse.json(
        {
          error:
            'No hay profesores activos en esta cohorte. Activá al menos un profesor antes de distribuir alumnos.',
        },
        { status: 400 }
      );
    }

    const { data: enrollmentsData, error: enrErr } = await db
      .from('enrollments')
      .select(
        'id, user_id, assigned_teacher_id, profiles!enrollments_user_id_fkey(id, assigned_teacher_id)'
      )
      .eq('cohort_id', cohortId)
      .eq('role', 'alumno');

    if (enrErr) {
      return NextResponse.json({ error: enrErr.message }, { status: 400 });
    }

    const mode = body.mode ?? 'unassigned_only';

    if (mode === 'all') {
      // Reset counts when redistributing everyone in the cohort
      for (const s of slots) {
        s.currentCount = 0;
      }
    }

    const targetEnrollments = (enrollmentsData ?? []).filter((e) => {
      if (mode === 'all') return true;
      const prof = Array.isArray(e.profiles) ? e.profiles[0] : e.profiles;
      const currentTid =
        (e.assigned_teacher_id as string | null) ??
        ((prof as { assigned_teacher_id?: string | null } | null)
          ?.assigned_teacher_id ?? null);
      return !currentTid;
    });

    let assignedCount = 0;
    let remainingUnassigned = 0;

    for (const enr of targetEnrollments) {
      const chosen = pickNextTeacherFromSlots(slots);
      if (!chosen) {
        remainingUnassigned += 1;
        continue;
      }

      await Promise.all([
        db
          .from('profiles')
          .update({ assigned_teacher_id: chosen.teacherId })
          .eq('id', enr.user_id),
        db
          .from('enrollments')
          .update({ assigned_teacher_id: chosen.teacherId })
          .eq('id', enr.id),
      ]);
      assignedCount += 1;
    }

    return NextResponse.json({
      ok: true,
      assignedCount,
      remainingUnassigned,
      totalEvaluated: targetEnrollments.length,
    });
  } catch (err) {
    console.error('Error in /api/admin/auto-assign-teachers:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Error al asignar alumnos automáticamente.',
      },
      { status: 500 }
    );
  }
}
