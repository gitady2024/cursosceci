import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { assignPendingStudentsForCohort } from '@/lib/teacher-assignment';

type CohortTeacherAction =
  | {
      action: 'set_cohort_cap';
      cohortId: string;
      maxStudentsPerTeacher: number | null;
    }
  | {
      action: 'toggle_teacher';
      cohortId: string;
      teacherId: string;
      isActive: boolean;
    }
  | {
      action: 'set_teacher_cap';
      cohortId: string;
      teacherId: string;
      maxStudents: number | null;
    }
  | {
      action: 'activate_many';
      cohortId: string;
      teacherIds: string[];
      isActive: boolean;
    };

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

    const body = (await request.json()) as CohortTeacherAction;
    if (!body.cohortId) {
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
    const now = new Date().toISOString();

    if (body.action === 'set_cohort_cap') {
      const cap =
        body.maxStudentsPerTeacher === null ||
        body.maxStudentsPerTeacher === undefined
          ? null
          : Math.floor(Number(body.maxStudentsPerTeacher));
      if (cap !== null && (!Number.isFinite(cap) || cap <= 0)) {
        return NextResponse.json(
          { error: 'El cupo máximo debe ser un número mayor a 0.' },
          { status: 400 }
        );
      }

      const { error } = await db
        .from('cohorts')
        .update({ max_students_per_teacher: cap })
        .eq('id', body.cohortId);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      const autoAssigned = await assignPendingStudentsForCohort(db, body.cohortId);
      return NextResponse.json({
        ok: true,
        maxStudentsPerTeacher: cap,
        autoAssigned,
      });
    }

    if (body.action === 'toggle_teacher') {
      const { data, error } = await db
        .from('cohort_teachers')
        .upsert(
          {
            cohort_id: body.cohortId,
            teacher_id: body.teacherId,
            is_active: body.isActive,
            invited_at: now,
            activated_at: body.isActive ? now : null,
            updated_at: now,
          },
          { onConflict: 'cohort_id,teacher_id' }
        )
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      const autoAssigned = body.isActive
        ? await assignPendingStudentsForCohort(db, body.cohortId)
        : null;
      return NextResponse.json({ ok: true, record: data, autoAssigned });
    }

    if (body.action === 'set_teacher_cap') {
      const cap =
        body.maxStudents === null || body.maxStudents === undefined
          ? null
          : Math.floor(Number(body.maxStudents));
      if (cap !== null && (!Number.isFinite(cap) || cap <= 0)) {
        return NextResponse.json(
          { error: 'El cupo individual debe ser mayor a 0.' },
          { status: 400 }
        );
      }

      const { data, error } = await db
        .from('cohort_teachers')
        .upsert(
          {
            cohort_id: body.cohortId,
            teacher_id: body.teacherId,
            max_students: cap,
            updated_at: now,
          },
          { onConflict: 'cohort_id,teacher_id' }
        )
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      const autoAssigned = await assignPendingStudentsForCohort(db, body.cohortId);
      return NextResponse.json({ ok: true, record: data, autoAssigned });
    }

    if (body.action === 'activate_many') {
      const ids = Array.from(new Set(body.teacherIds ?? [])).filter(Boolean);
      if (ids.length === 0) {
        return NextResponse.json({ ok: true, records: [] });
      }

      const rows = ids.map((teacherId) => ({
        cohort_id: body.cohortId,
        teacher_id: teacherId,
        is_active: body.isActive,
        invited_at: now,
        activated_at: body.isActive ? now : null,
        updated_at: now,
      }));

      const { data, error } = await db
        .from('cohort_teachers')
        .upsert(rows, { onConflict: 'cohort_id,teacher_id' })
        .select('*');

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      const autoAssigned = body.isActive
        ? await assignPendingStudentsForCohort(db, body.cohortId)
        : null;
      return NextResponse.json({ ok: true, records: data ?? [], autoAssigned });
    }

    return NextResponse.json({ error: 'Acción no válida' }, { status: 400 });
  } catch (err) {
    console.error('Error in /api/admin/cohort-teachers:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Error inesperado al actualizar profesores de la cohorte.',
      },
      { status: 500 }
    );
  }
}
