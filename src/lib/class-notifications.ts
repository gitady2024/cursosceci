import type { SupabaseClient } from '@supabase/supabase-js';
import { sendWorkspaceEmail } from '@/lib/google-workspace';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendClassMeetEmails({
  supabase,
  moduleId,
}: {
  supabase: SupabaseClient;
  moduleId: string;
}): Promise<{
  sentCount: number;
  failedCount: number;
  totalStudents: number;
  firstError?: string;
}> {
  const { data: mod, error: modErr } = await supabase
    .from('modules')
    .select(
      'id, course_id, cohort_id, teacher_id, title, class_date, meeting_url, teacher:teacher_id(full_name), courses(title)'
    )
    .eq('id', moduleId)
    .single();

  if (modErr || !mod) {
    throw new Error(modErr?.message ?? 'Clase no encontrada.');
  }

  if (!mod.meeting_url) {
    throw new Error('La clase todavía no tiene un enlace de Google Meet.');
  }

  let enrQuery = supabase
    .from('enrollments')
    .select('user_id, assigned_teacher_id')
    .eq('course_id', mod.course_id)
    .eq('role', 'alumno');

  if (mod.cohort_id) {
    enrQuery = enrQuery.eq('cohort_id', mod.cohort_id);
  }

  const { data: enrollments, error: enrErr } = await enrQuery;
  if (enrErr) {
    throw new Error(enrErr.message);
  }

  const studentIds = Array.from(
    new Set((enrollments ?? []).map((e) => e.user_id))
  );

  if (studentIds.length === 0) {
    return { sentCount: 0, failedCount: 0, totalStudents: 0 };
  }

  const { data: profiles, error: profErr } = await supabase
    .from('profiles')
    .select('id, full_name, email, assigned_teacher_id')
    .in('id', studentIds);

  if (profErr) {
    throw new Error(profErr.message);
  }

  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
  const targetStudents = (enrollments ?? [])
    .filter((e) => {
      if (!mod.teacher_id) return true;
      const p = profileMap.get(e.user_id);
      const effectiveTeacher =
        e.assigned_teacher_id ?? p?.assigned_teacher_id ?? null;
      return effectiveTeacher === mod.teacher_id;
    })
    .map((e) => profileMap.get(e.user_id))
    .filter(
      (p): p is NonNullable<typeof p> => Boolean(p && p.email?.trim())
    );

  if (targetStudents.length === 0) {
    return { sentCount: 0, failedCount: 0, totalStudents: 0 };
  }

  const courseRel = Array.isArray(mod.courses) ? mod.courses[0] : mod.courses;
  const teacherRel = Array.isArray(mod.teacher) ? mod.teacher[0] : mod.teacher;
  const courseTitle = courseRel?.title ?? 'Curso';
  const teacherName = teacherRel?.full_name ?? 'tu profesor/a';
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ||
    'https://cursosceci.com';
  const campusClasesUrl = `${appUrl}/campus/clases`;

  const formattedDate = mod.class_date
    ? new Date(mod.class_date).toLocaleDateString('es-AR', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'America/Argentina/Buenos_Aires',
      })
    : 'Próximamente';

  const subject = `[${courseTitle}] Enlace disponible: ${mod.title}`;

  let sentCount = 0;
  let failedCount = 0;
  let firstError: string | undefined;

  // Send in small batches with a brief pause to respect Gmail API rate limits
  const BATCH_SIZE = 5;
  for (let i = 0; i < targetStudents.length; i += BATCH_SIZE) {
    const batch = targetStudents.slice(i, i + BATCH_SIZE);

    const results = await Promise.allSettled(
      batch.map((student) => {
        const firstName = student.full_name?.trim().split(/\s+/)[0] || 'Hola';

        const textBody = [
          `Hola ${firstName},`,
          '',
          `Ya tenés disponible en el campus el enlace de Google Meet para tu próxima clase de ${courseTitle}:`,
          `• Clase: ${mod.title}`,
          `• Fecha y hora: ${formattedDate} hs`,
          `• Profesor/a: ${teacherName}`,
          '',
          `Podés ingresar desde tu aula en el campus (${campusClasesUrl}) o directamente desde este enlace:`,
          mod.meeting_url!,
          '',
          '¡Te esperamos!',
          'Coordinación — SIGECU',
        ].join('\n');

        const htmlBody = `
<div style="font-family: Arial, Helvetica, sans-serif; color: #1e293b; max-width: 560px; margin: 0 auto; line-height: 1.55;">
  <h2 style="color: #0f172a; margin-bottom: 8px;">¡Tu clase ya tiene enlace de ingreso!</h2>
  <p>Hola <strong>${escapeHtml(firstName)}</strong>,</p>
  <p>Ya está disponible en el campus el acceso de Google Meet para tu próxima clase de <strong>${escapeHtml(courseTitle)}</strong>:</p>
  <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; margin: 16px 0;">
    <p style="margin: 4px 0;"><strong>Clase:</strong> ${escapeHtml(mod.title)}</p>
    <p style="margin: 4px 0;"><strong>Fecha y hora:</strong> ${escapeHtml(formattedDate)} hs</p>
    <p style="margin: 4px 0;"><strong>Profesor/a:</strong> ${escapeHtml(teacherName)}</p>
  </div>
  <p style="margin: 20px 0;">
    <a href="${escapeHtml(campusClasesUrl)}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: bold; padding: 10px 18px; border-radius: 8px; margin-right: 8px;">Ir a Trabajo de clase</a>
    <a href="${escapeHtml(mod.meeting_url!)}" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; font-weight: bold; padding: 10px 18px; border-radius: 8px;">Unirse al Meet</a>
  </p>
  <p style="font-size: 12px; color: #64748b; margin-top: 24px;">
    Si los botones no funcionan, copiá este enlace en tu navegador: ${escapeHtml(mod.meeting_url!)}
  </p>
</div>`;

        return sendWorkspaceEmail({
          toEmail: student.email,
          subject,
          textBody,
          htmlBody,
        });
      })
    );

    for (const r of results) {
      if (r.status === 'fulfilled') {
        sentCount++;
      } else {
        failedCount++;
        if (!firstError) {
          firstError =
            r.reason instanceof Error ? r.reason.message : String(r.reason);
        }
      }
    }

    if (i + BATCH_SIZE < targetStudents.length) {
      await sleep(250);
    }
  }

  if (sentCount > 0) {
    // Also insert in-app notifications for those students
    const notificationRows = targetStudents.map((s) => ({
      user_id: s.id,
      course_id: mod.course_id,
      cohort_id: mod.cohort_id,
      type: 'class_date',
      title: `Enlace listo: ${mod.title}`,
      message: `Clase el ${formattedDate} hs. Ya podés ingresar desde Trabajo de clase.`,
      link_url: '/campus/clases',
    }));

    if (notificationRows.length > 0) {
      await supabase.from('notifications').insert(notificationRows);
    }

    await supabase
      .from('modules')
      .update({ reminder_48h_sent_at: new Date().toISOString() })
      .eq('id', moduleId);
  }

  return {
    sentCount,
    failedCount,
    totalStudents: targetStudents.length,
    firstError,
  };
}
