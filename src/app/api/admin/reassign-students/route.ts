import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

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
      cohortId?: string | null;
      studentIds?: string[];
      teacherId?: string | null;
    };

    const studentIds = Array.from(new Set(body.studentIds ?? [])).filter(
      Boolean
    );
    if (studentIds.length === 0) {
      return NextResponse.json(
        { error: 'Seleccioná al menos un alumno.' },
        { status: 400 }
      );
    }

    const nextTeacherId = body.teacherId ? body.teacherId : null;
    const db =
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.NEXT_PUBLIC_SUPABASE_URL
        ? createAdminClient()
        : supabase;

    const { error: profErr } = await db
      .from('profiles')
      .update({ assigned_teacher_id: nextTeacherId })
      .in('id', studentIds);

    if (profErr) {
      return NextResponse.json({ error: profErr.message }, { status: 400 });
    }

    if (body.cohortId) {
      const { error: enrErr } = await db
        .from('enrollments')
        .update({ assigned_teacher_id: nextTeacherId })
        .eq('cohort_id', body.cohortId)
        .in('user_id', studentIds);

      if (enrErr) {
        return NextResponse.json({ error: enrErr.message }, { status: 400 });
      }
    }

    return NextResponse.json({
      ok: true,
      updatedCount: studentIds.length,
      teacherId: nextTeacherId,
    });
  } catch (err) {
    console.error('Error in /api/admin/reassign-students:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Error inesperado al reasignar alumnos.',
      },
      { status: 500 }
    );
  }
}
