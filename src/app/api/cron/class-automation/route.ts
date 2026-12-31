import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  findAndArchiveMeetRecording,
  isGoogleWorkspaceConfigured,
} from '@/lib/google-workspace';
import { sendClassMeetEmails } from '@/lib/class-notifications';

export async function POST(request: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET?.trim();
    const authHeader = request.headers.get('authorization');

    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    if (!isGoogleWorkspaceConfigured()) {
      return NextResponse.json(
        { error: 'Google Workspace no está configurado.' },
        { status: 503 }
      );
    }

    const adminSupabase = createAdminClient();
    const now = new Date();
    const in48Hours = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const lookback48Hours = new Date(now.getTime() - 48 * 60 * 60 * 1000);

    // 1. Send 48h-before email reminders for upcoming classes with Meet URL
    const { data: upcomingModules } = await adminSupabase
      .from('modules')
      .select('id')
      .eq('is_published', true)
      .not('meeting_url', 'is', null)
      .is('reminder_48h_sent_at', null)
      .gte('class_date', now.toISOString())
      .lte('class_date', in48Hours.toISOString());

    const reminderResults: Array<{
      moduleId: string;
      sentCount?: number;
      error?: string;
    }> = [];

    for (const mod of upcomingModules ?? []) {
      try {
        const res = await sendClassMeetEmails({
          supabase: adminSupabase,
          moduleId: mod.id,
        });
        reminderResults.push({ moduleId: mod.id, sentCount: res.sentCount });
      } catch (err) {
        reminderResults.push({
          moduleId: mod.id,
          error: err instanceof Error ? err.message : 'Error enviando aviso',
        });
      }
    }

    // 2. Collect recordings for finished classes (ended >= 30 min ago, within last 48h)
    const { data: finishedModules } = await adminSupabase
      .from('modules')
      .select(
        'id, course_id, cohort_id, teacher_id, title, class_date, duration_minutes, meeting_url, workspace_rooms(workspace_email), teacher:teacher_id(full_name), cohorts(name)'
      )
      .not('workspace_room_id', 'is', null)
      .not('class_date', 'is', null)
      .in('recording_status', ['pending', 'not_found'])
      .gte('class_date', lookback48Hours.toISOString())
      .lte('class_date', now.toISOString());

    const recordingResults: Array<{
      moduleId: string;
      found: boolean;
      error?: string;
    }> = [];

    for (const mod of finishedModules ?? []) {
      const classEndPlusBuffer =
        new Date(mod.class_date!).getTime() +
        ((mod.duration_minutes ?? 120) + 30) * 60 * 1000;

      if (now.getTime() < classEndPlusBuffer) {
        continue;
      }

      const roomRel = Array.isArray(mod.workspace_rooms)
        ? mod.workspace_rooms[0]
        : mod.workspace_rooms;
      const roomEmail = roomRel?.workspace_email;
      if (!roomEmail) continue;

      const teacherRel = Array.isArray(mod.teacher)
        ? mod.teacher[0]
        : mod.teacher;
      const cohortRel = Array.isArray(mod.cohorts)
        ? mod.cohorts[0]
        : mod.cohorts;

      try {
        const rec = await findAndArchiveMeetRecording({
          roomEmail,
          classTitle: mod.title,
          classDateIso: mod.class_date!,
          meetingUrl: mod.meeting_url,
          cohortName: cohortRel?.name ?? null,
          teacherName: teacherRel?.full_name ?? null,
        });

        if (!rec.found) {
          await adminSupabase
            .from('modules')
            .update({ recording_status: 'not_found' })
            .eq('id', mod.id);
          recordingResults.push({ moduleId: mod.id, found: false });
          continue;
        }

        await adminSupabase.from('resources').insert({
          course_id: mod.course_id,
          cohort_id: mod.cohort_id,
          module_id: mod.id,
          teacher_id: mod.teacher_id,
          title: `Grabación: ${mod.title}`,
          description:
            'Grabación de la clase archivada automáticamente en Google Drive.',
          resource_type: 'link',
          external_url: rec.webViewLink,
          author_id: mod.teacher_id,
          author_role: 'coordinacion',
          is_visible_to_students: true,
        });

        await adminSupabase
          .from('modules')
          .update({ recording_status: 'published' })
          .eq('id', mod.id);

        recordingResults.push({ moduleId: mod.id, found: true });
      } catch (err) {
        recordingResults.push({
          moduleId: mod.id,
          found: false,
          error: err instanceof Error ? err.message : 'Error en grabación',
        });
      }
    }

    return NextResponse.json({
      ok: true,
      remindersProcessed: reminderResults.length,
      reminderResults,
      recordingsProcessed: recordingResults.length,
      recordingResults,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Error ejecutando cron de clases.',
      },
      { status: 500 }
    );
  }
}
