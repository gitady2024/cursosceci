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

    const admin = createAdminClient();
    const slots = await getActiveTeacherCapacities(cohortId);

    if (slots.length === 0) {
      return NextResponse.json(
        {
          error:
            'No hay profesores activos en esta cohorte. Activá al menos un profesor antes de distribuir alumnos.',
        },
        { status: 400 }
      );
    }

    const { data: enrollmentsData, error: enrErr } = await admin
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
        admin
          .from('profiles')
          .update({ assigned_teacher_id: chosen.teacherId })
          .eq('id', enr.user_id),
        admin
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
  } catch {
    return NextResponse.json(
      { error: 'Error al asignar alumnos automáticamente.' },
      { status: 500 }
    );
  }
}
