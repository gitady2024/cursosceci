import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  createCalendarMeetEvent,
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

    const body = (await request.json()) as { moduleIds?: string[] };
    const moduleIds = Array.isArray(body.moduleIds) ? body.moduleIds : [];

    if (moduleIds.length === 0) {
      return NextResponse.json(
        { error: 'Se requiere al menos un moduleId.' },
        { status: 400 }
      );
    }

    const { data: modules, error: fetchErr } = await supabase
      .from('modules')
      .select(
        'id, title, description, class_date, duration_minutes, teacher_id, workspace_room_id, meeting_url, workspace_rooms(workspace_email), teacher:teacher_id(full_name, email)'
      )
      .in('id', moduleIds);

    if (fetchErr || !modules) {
      return NextResponse.json(
        { error: fetchErr?.message ?? 'No se pudieron leer las clases.' },
        { status: 500 }
      );
    }

    const updated: Array<{
      id: string;
      meeting_url: string;
      google_event_id: string;
    }> = [];
    const errors: Array<{ id: string; error: string }> = [];

    for (const mod of modules) {
      if (caller.role === 'profesor' && mod.teacher_id !== userId) {
        errors.push({ id: mod.id, error: 'Sin permiso sobre esta clase.' });
        continue;
      }

      const roomRel = Array.isArray(mod.workspace_rooms)
        ? mod.workspace_rooms[0]
        : mod.workspace_rooms;
      const roomEmail = roomRel?.workspace_email;

      if (!roomEmail) {
        errors.push({
          id: mod.id,
          error: 'La clase no tiene una Sala Workspace asignada.',
        });
        continue;
      }

      if (!mod.class_date) {
        errors.push({
          id: mod.id,
          error: 'La clase no tiene fecha y hora definida.',
        });
        continue;
      }

      const teacherRel = Array.isArray(mod.teacher)
        ? mod.teacher[0]
        : mod.teacher;

      try {
        const { eventId, meetingUrl } = await createCalendarMeetEvent({
          roomEmail,
          summary: teacherRel?.full_name
            ? `${mod.title} — ${teacherRel.full_name}`
            : mod.title,
          description: mod.description,
          startIso: mod.class_date,
          durationMinutes: mod.duration_minutes ?? 120,
          attendeeEmails: teacherRel?.email ? [teacherRel.email] : [],
        });

        const { error: updErr } = await supabase
          .from('modules')
          .update({
            meeting_url: meetingUrl,
            google_event_id: eventId,
          })
          .eq('id', mod.id);

        if (updErr) {
          errors.push({ id: mod.id, error: updErr.message });
        } else {
          updated.push({
            id: mod.id,
            meeting_url: meetingUrl,
            google_event_id: eventId,
          });
        }
      } catch (err) {
        errors.push({
          id: mod.id,
          error: err instanceof Error ? err.message : 'Error generando Meet',
        });
      }
    }

    return NextResponse.json({ updated, errors });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Error interno al generar enlaces de Meet.',
      },
      { status: 500 }
    );
  }
}
