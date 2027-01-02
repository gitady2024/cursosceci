import {
  isGoogleWorkspaceConfigured,
  sendWorkspaceEmail,
} from '@/lib/google-workspace';

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ||
  'https://cursosceci.com';

export async function sendOnboardingEmail({
  toEmail,
  fullName,
  role,
  passwordMode,
  initialPassword,
  mustChangePassword,
  assignedTeacherName,
}: {
  toEmail: string;
  fullName: string;
  role: 'profesor' | 'alumno';
  passwordMode: 'dni' | 'random';
  initialPassword: string;
  mustChangePassword: boolean;
  assignedTeacherName?: string;
}): Promise<{ sent: boolean; error?: string }> {
  if (!isGoogleWorkspaceConfigured()) {
    return {
      sent: false,
      error: 'Google Workspace no está configurado para enviar emails.',
    };
  }

  const loginUrl = `${SITE_URL}/login`;
  const roleLabel = role === 'profesor' ? 'Profesor/a' : 'Alumno/a';
  const passwordHint =
    passwordMode === 'dni'
      ? 'tu número de DNI (solo números, sin puntos)'
      : initialPassword;

  const subject = `Acceso al Campus Virtual (${roleLabel}) — Cursos CECI`;

  const teacherLineText = assignedTeacherName
    ? `\nProfesor/a asignado/a: ${assignedTeacherName}\n`
    : '';
  const teacherLineHtml = assignedTeacherName
    ? `<p style="margin:0 0 12px;"><strong>Profesor/a asignado/a:</strong> ${assignedTeacherName}</p>`
    : '';

  const changeStepText = mustChangePassword
    ? '2. Al ingresar por primera vez, el sistema te pedirá crear una nueva contraseña personal (mínimo 6 caracteres, con al menos una mayúscula, una minúscula y un número).'
    : '2. Una vez dentro podrás comenzar a utilizar el Campus Virtual.';

  const changeStepHtml = mustChangePassword
    ? '<li>Al ingresar por primera vez, el sistema te pedirá <strong>crear una nueva contraseña personal</strong> (mínimo 6 caracteres, con al menos una mayúscula, una minúscula y un número).</li>'
    : '<li>Una vez dentro podrás comenzar a utilizar el Campus Virtual.</li>';

  const textBody = `Hola ${fullName},

Ya tenés habilitada tu cuenta (${roleLabel}) en el Campus Virtual de Cursos CECI.
${teacherLineText}
Para ingresar seguí estos pasos:
1. Entrá a ${loginUrl}
   - Usuario (email): ${toEmail}
   - Contraseña inicial: ${passwordHint}
${changeStepText}

Saludos,
Coordinación — Cursos CECI`;

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;color:#1e293b;max-width:560px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#0f172a;font-size:18px;">Bienvenido/a al Campus Virtual</h2>
      <p style="margin:0 0 12px;">Hola <strong>${fullName}</strong>,</p>
      <p style="margin:0 0 12px;">Ya tenés habilitada tu cuenta como <strong>${roleLabel}</strong> en el Campus Virtual de Cursos CECI.</p>
      ${teacherLineHtml}
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;margin:16px 0;">
        <p style="margin:0 0 8px;font-weight:bold;color:#0f172a;">Cómo ingresar por primera vez:</p>
        <ol style="margin:0;padding-left:18px;line-height:1.6;">
          <li>Ingresá a <a href="${loginUrl}" style="color:#2563eb;">${loginUrl}</a><br/>
            <strong>Email:</strong> ${toEmail}<br/>
            <strong>Contraseña inicial:</strong> ${passwordHint}
          </li>
          ${changeStepHtml}
        </ol>
      </div>
      <p style="margin:0;font-size:12px;color:#64748b;">Coordinación — Cursos CECI</p>
    </div>
  `;

  try {
    await sendWorkspaceEmail({
      toEmail,
      subject,
      textBody,
      htmlBody,
    });
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'Error al enviar email.',
    };
  }
}

export async function sendAdminPasswordChangeEmail({
  toEmail,
  fullName,
  role,
  temporaryPassword,
}: {
  toEmail: string;
  fullName: string;
  role: 'profesor' | 'alumno' | 'coordinacion';
  temporaryPassword: string;
}): Promise<{ sent: boolean; error?: string }> {
  if (!isGoogleWorkspaceConfigured()) {
    return {
      sent: false,
      error: 'Google Workspace no está configurado para enviar emails.',
    };
  }

  const loginUrl = `${SITE_URL}/login`;
  const roleLabel =
    role === 'profesor'
      ? 'Profesor/a'
      : role === 'coordinacion'
        ? 'Coordinación'
        : 'Alumno/a';

  const subject = `Nueva contraseña temporal (${roleLabel}) — Cursos CECI`;

  const textBody = `Hola ${fullName},

Coordinación ha actualizado tu contraseña de acceso al Campus Virtual de Cursos CECI.

Tus datos de ingreso:
- Link: ${loginUrl}
- Email: ${toEmail}
- Contraseña temporal: ${temporaryPassword}

Por seguridad, al ingresar con esta clave temporal el sistema te pedirá crear una nueva contraseña personal.

Saludos,
Coordinación — Cursos CECI`;

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;color:#1e293b;max-width:560px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#0f172a;font-size:18px;">Actualización de contraseña</h2>
      <p style="margin:0 0 12px;">Hola <strong>${fullName}</strong>,</p>
      <p style="margin:0 0 12px;">Coordinación actualizó tu contraseña de acceso al Campus Virtual de Cursos CECI.</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;margin:16px 0;line-height:1.6;">
        <p style="margin:0 0 6px;"><strong>Ingreso:</strong> <a href="${loginUrl}" style="color:#2563eb;">${loginUrl}</a></p>
        <p style="margin:0 0 6px;"><strong>Email:</strong> ${toEmail}</p>
        <p style="margin:0;"><strong>Contraseña temporal:</strong> <code style="background:#e2e8f0;padding:2px 6px;border-radius:4px;font-weight:bold;">${temporaryPassword}</code></p>
      </div>
      <p style="margin:0 0 12px;font-size:13px;color:#475569;">Esta clave es <strong>temporal</strong>: al ingresar, el sistema te pedirá reemplazarla por una contraseña propia.</p>
      <p style="margin:0;font-size:12px;color:#64748b;">Coordinación — Cursos CECI</p>
    </div>
  `;

  try {
    await sendWorkspaceEmail({
      toEmail,
      subject,
      textBody,
      htmlBody,
    });
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'Error al enviar email.',
    };
  }
}
