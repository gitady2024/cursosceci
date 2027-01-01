import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { assignPendingStudentsForCohort } from '@/lib/teacher-assignment';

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

    const result = await assignPendingStudentsForCohort(
      db,
      cohortId,
      body.mode ?? 'unassigned_only'
    );

    if (!result.hasActiveTeachers) {
      return NextResponse.json(
        {
          error:
            'No hay profesores activos en esta cohorte. Activá al menos un profesor antes de distribuir alumnos.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      assignedCount: result.assignedCount,
      remainingUnassigned: result.remainingUnassigned,
      totalEvaluated: result.totalEvaluated,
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
