import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  findAndArchiveMeetRecording,
  isGoogleWorkspaceConfigured,
} from '@/lib/google-workspace';

export async function POST(request: Request) {
  try {
    if (!isGoogleWorkspaceConfigured()) {
      return NextResponse.json(
        {
          error:
            'Falta configurar GOOGLE_SERVICE_ACCOUNT_EMAIL y GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY en .env.local.',
        },
        { status: 503 }
      );
    }

    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;

    if (!userId) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const { data: caller } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single();

    if (caller?.role !== 'coordinacion' && caller?.role !== 'profesor') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }

    const body = (await request.json()) as { moduleId?: string };
    if (!body.moduleId) {
      return NextResponse.json(
        { error: 'Se requiere moduleId.' },
        { status: 400 }
      );
    }

    const { data: mod, error: fetchErr } = await supabase
      .from('modules')
      .select(
        'id, course_id, cohort_id, teacher_id, title, class_date, meeting_url, workspace_rooms(workspace_email), teacher:teacher_id(full_name), cohorts(name)'
      )
      .eq('id', body.moduleId)
      .single();

    if (fetchErr || !mod) {
      return NextResponse.json(
        { error: fetchErr?.message ?? 'Clase no encontrada.' },
        { status: 404 }
      );
    }

    if (caller.role === 'profesor' && mod.teacher_id !== userId) {
      return NextResponse.json(
        { error: 'Sin permiso sobre esta clase.' },
        { status: 403 }
      );
    }

    const roomRel = Array.isArray(mod.workspace_rooms)
      ? mod.workspace_rooms[0]
      : mod.workspace_rooms;
    const roomEmail = roomRel?.workspace_email;

    if (!roomEmail || !mod.class_date) {
      return NextResponse.json(
        { error: 'La clase necesita Sala Workspace y fecha asignadas.' },
        { status: 400 }
      );
    }

    const teacherRel = Array.isArray(mod.teacher) ? mod.teacher[0] : mod.teacher;
    const cohortRel = Array.isArray(mod.cohorts) ? mod.cohorts[0] : mod.cohorts;

    const result = await findAndArchiveMeetRecording({
      roomEmail,
      classTitle: mod.title,
      classDateIso: mod.class_date,
      meetingUrl: mod.meeting_url,
      cohortName: cohortRel?.name ?? null,
      teacherName: teacherRel?.full_name ?? null,
    });

    if (!result.found) {
      await supabase
        .from('modules')
        .update({ recording_status: 'not_found' })
        .eq('id', mod.id);

      return NextResponse.json({
        found: false,
        message:
          'Todavía no apareció la grabación en el Drive de la sala (Google Meet suele demorar unos minutos tras finalizar).',
      });
    }

    const { data: resource, error: resErr } = await supabase
      .from('resources')
      .insert({
        course_id: mod.course_id,
        cohort_id: mod.cohort_id,
        module_id: mod.id,
        teacher_id: mod.teacher_id,
        title: `Grabación: ${mod.title}`,
        description: `Grabación de la clase archivada automáticamente en Google Drive.`,
        resource_type: 'link',
        external_url: result.webViewLink,
        author_id: userId,
        author_role: caller.role === 'coordinacion' ? 'coordinacion' : 'profesor',
        is_visible_to_students: true,
      })
      .select('*, profiles:author_id(id, full_name, role)')
      .single();

    if (resErr) {
      return NextResponse.json({ error: resErr.message }, { status: 500 });
    }

    await supabase
      .from('modules')
      .update({ recording_status: 'published' })
      .eq('id', mod.id);

    return NextResponse.json({
      found: true,
      webViewLink: result.webViewLink,
      resource,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Error interno al recolectar grabación.',
      },
      { status: 500 }
    );
  }
}
