import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  generateCertificatePdfBuffer,
  generateVerificationCode,
} from '@/lib/certificate-pdf';
import {
  ensureDriveFolder,
  isGoogleWorkspaceConfigured,
  sendWorkspaceEmail,
  uploadPdfToDrive,
} from '@/lib/google-workspace';

interface CertificateTemplateRow {
  id: string;
  cohort_id: string;
  course_id: string;
  image_path: string;
  text_template: string;
  text_y_percent: number;
  font_size: number;
  text_color: string;
  cover_placeholder: boolean;
  drive_folder_id: string | null;
}

interface CertificateIssueRow {
  id: string;
  cohort_id: string;
  student_id: string;
  drive_file_id: string | null;
  drive_file_url: string | null;
  email_sent: boolean;
  issued_at: string;
  verification_code?: string | null;
}

async function getAuthorizedContext() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'No autorizado', status: 401 as const };

  const { data: caller } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single<{ role: string }>();

  if (caller?.role !== 'coordinacion') {
    return { error: 'Solo Coordinación', status: 403 as const };
  }

  const db =
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_URL
      ? createAdminClient()
      : supabase;

  return { user, supabase, db };
}

async function loadCohortEligibility(
  db: ReturnType<typeof createAdminClient>,
  cohortId: string
) {
  const { data: cohort } = await db
    .from('cohorts')
    .select('id, course_id, name, code')
    .eq('id', cohortId)
    .single<{ id: string; course_id: string; name: string; code: string }>();

  if (!cohort) {
    throw new Error('Cohorte no encontrada.');
  }

  const [
    { data: enrollments },
    { data: exams },
    { data: surveys },
    { data: template },
    { data: issues },
  ] = await Promise.all([
    db
      .from('enrollments')
      .select(
        'user_id, class_1_attended, class_2_attended, profiles!enrollments_user_id_fkey(id, full_name, email, dni)'
      )
      .eq('cohort_id', cohortId)
      .eq('role', 'alumno'),
    db.from('exams').select('id').eq('course_id', cohort.course_id),
    db.from('surveys').select('id').eq('course_id', cohort.course_id),
    db
      .from('certificate_templates')
      .select('*')
      .eq('cohort_id', cohortId)
      .maybeSingle<CertificateTemplateRow>(),
    db
      .from('certificate_issues')
      .select('*')
      .eq('cohort_id', cohortId)
      .returns<CertificateIssueRow[]>(),
  ]);

  const examIds = (exams ?? []).map((e) => e.id as string);
  const surveyIds = (surveys ?? []).map((s) => s.id as string);

  const [{ data: passedAttempts }, { data: surveySubs }] = await Promise.all([
    examIds.length > 0
      ? db
          .from('exam_attempts')
          .select('student_id')
          .in('exam_id', examIds)
          .eq('passed', true)
      : Promise.resolve({ data: [] as Array<{ student_id: string }> }),
    surveyIds.length > 0
      ? db
          .from('survey_submissions')
          .select('user_id')
          .in('survey_id', surveyIds)
      : Promise.resolve({ data: [] as Array<{ user_id: string }> }),
  ]);

  const passedStudentIds = new Set(
    (passedAttempts ?? []).map((a) => a.student_id as string)
  );
  const surveyStudentIds = new Set(
    (surveySubs ?? []).map((s) => s.user_id as string)
  );
  const issueByStudentId = new Map(
    (issues ?? []).map((i) => [i.student_id, i])
  );

  const students = (enrollments ?? [])
    .map((enr) => {
      const prof = (
        Array.isArray(enr.profiles) ? enr.profiles[0] : enr.profiles
      ) as {
        id: string;
        full_name: string;
        email: string;
        dni?: string | null;
      } | null;

      if (!prof) return null;

      const class1 = Boolean(enr.class_1_attended);
      const class2 = Boolean(enr.class_2_attended);
      const examPassed = passedStudentIds.has(prof.id);
      const surveyCompleted = surveyStudentIds.has(prof.id);
      const eligible = class1 && class2 && examPassed && surveyCompleted;
      const issue = issueByStudentId.get(prof.id);

      return {
        studentId: prof.id,
        fullName: prof.full_name,
        email: prof.email,
        dni: prof.dni ?? '',
        class1,
        class2,
        examPassed,
        surveyCompleted,
        eligible,
        alreadyIssued: Boolean(issue),
        driveFileUrl: issue?.drive_file_url ?? null,
        emailSent: issue?.email_sent ?? false,
        issuedAt: issue?.issued_at ?? null,
        verificationCode: issue?.verification_code ?? null,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));

  let templateUrl: string | null = null;
  if (template?.image_path) {
    const { data: signed } = await db.storage
      .from('course-resources')
      .createSignedUrl(template.image_path, 600);
    templateUrl = signed?.signedUrl ?? null;
  }

  return {
    cohort,
    template: template ?? null,
    templateUrl,
    students,
  };
}

export async function GET(request: Request) {
  try {
    const auth = await getAuthorizedContext();
    if ('error' in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(request.url);
    const cohortId = searchParams.get('cohortId');
    if (!cohortId) {
      return NextResponse.json(
        { error: 'Falta cohortId.' },
        { status: 400 }
      );
    }

    const data = await loadCohortEligibility(
      auth.db as ReturnType<typeof createAdminClient>,
      cohortId
    );
    return NextResponse.json({
      ...data,
      workspaceConfigured: isGoogleWorkspaceConfigured(),
    });
  } catch (err) {
    console.error('GET /api/admin/certificates error:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Error cargando estado de certificados.',
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await getAuthorizedContext();
    if ('error' in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const db = auth.db as ReturnType<typeof createAdminClient>;
    const contentType = request.headers.get('content-type') ?? '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const cohortId = String(formData.get('cohortId') ?? '');
      const courseId = String(formData.get('courseId') ?? '');
      const textTemplate = String(
        formData.get('textTemplate') ?? '<<Nombre Completo>> , DNI <<DNI>>'
      );
      const textYPercent = Number(formData.get('textYPercent') ?? 37.5);
      const fontSize = Number(formData.get('fontSize') ?? 22);
      const textColor = String(formData.get('textColor') ?? '#5b84b1');
      const coverPlaceholder =
        String(formData.get('coverPlaceholder') ?? 'true') === 'true';
      const file = formData.get('file') as File | null;

      if (!cohortId || !courseId) {
        return NextResponse.json(
          { error: 'Falta cohortId o courseId.' },
          { status: 400 }
        );
      }

      const { data: existingTpl } = await db
        .from('certificate_templates')
        .select('image_path')
        .eq('cohort_id', cohortId)
        .maybeSingle<{ image_path: string }>();

      let imagePath = existingTpl?.image_path ?? '';

      if (file && file.size > 0) {
        const ext = (file.name.split('.').pop() ?? 'png').toLowerCase();
        if (!['png', 'jpg', 'jpeg'].includes(ext)) {
          return NextResponse.json(
            { error: 'El modelo debe ser una imagen PNG o JPG.' },
            { status: 400 }
          );
        }
        imagePath = `certificates/${cohortId}/template.${ext}`;
        const bytes = Buffer.from(await file.arrayBuffer());
        const { error: uploadErr } = await db.storage
          .from('course-resources')
          .upload(imagePath, bytes, {
            upsert: true,
            contentType: ext === 'png' ? 'image/png' : 'image/jpeg',
          });

        if (uploadErr) {
          return NextResponse.json(
            { error: `Error subiendo imagen: ${uploadErr.message}` },
            { status: 400 }
          );
        }
      }

      if (!imagePath) {
        return NextResponse.json(
          { error: 'Subí una imagen modelo (PNG o JPG) para el certificado.' },
          { status: 400 }
        );
      }

      const { data: savedTpl, error: saveErr } = await db
        .from('certificate_templates')
        .upsert(
          {
            cohort_id: cohortId,
            course_id: courseId,
            image_path: imagePath,
            text_template: textTemplate,
            text_y_percent: textYPercent,
            font_size: fontSize,
            text_color: textColor,
            cover_placeholder: coverPlaceholder,
            updated_by: auth.user.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'cohort_id' }
        )
        .select('*')
        .single();

      if (saveErr) {
        return NextResponse.json({ error: saveErr.message }, { status: 400 });
      }

      const { data: signed } = await db.storage
        .from('course-resources')
        .createSignedUrl(imagePath, 600);

      return NextResponse.json({
        ok: true,
        template: savedTpl,
        templateUrl: signed?.signedUrl ?? null,
      });
    }

    const body = (await request.json()) as {
      action: 'issue_certificates';
      cohortId: string;
      includeAlreadyIssued?: boolean;
    };

    if (body.action !== 'issue_certificates' || !body.cohortId) {
      return NextResponse.json({ error: 'Acción inválida.' }, { status: 400 });
    }

    if (!isGoogleWorkspaceConfigured()) {
      return NextResponse.json(
        {
          error:
            'Falta configurar Google Workspace (GOOGLE_SERVICE_ACCOUNT_EMAIL y GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) para guardar en Drive y enviar emails.',
        },
        { status: 503 }
      );
    }

    const { cohort, template, students } = await loadCohortEligibility(
      db,
      body.cohortId
    );

    if (!template?.image_path) {
      return NextResponse.json(
        { error: 'Primero cargá y guardá el modelo de certificado.' },
        { status: 400 }
      );
    }

    const targets = students.filter(
      (s) => s.eligible && (body.includeAlreadyIssued || !s.alreadyIssued)
    );

    if (targets.length === 0) {
      return NextResponse.json(
        {
          error:
            'No hay alumnos elegibles pendientes de emisión en esta cohorte.',
        },
        { status: 400 }
      );
    }

    const { data: imgBlob, error: dlErr } = await db.storage
      .from('course-resources')
      .download(template.image_path);

    if (dlErr || !imgBlob) {
      return NextResponse.json(
        { error: 'No se pudo descargar la imagen modelo del certificado.' },
        { status: 500 }
      );
    }

    const imageBase64 = Buffer.from(await imgBlob.arrayBuffer()).toString(
      'base64'
    );
    const imageFormat: 'PNG' | 'JPEG' = template.image_path
      .toLowerCase()
      .endsWith('.png')
      ? 'PNG'
      : 'JPEG';

    const folderName = `Certificados ${cohort.name}`;
    const folder = await ensureDriveFolder({ folderName });

    if (folder.id !== template.drive_folder_id) {
      await db
        .from('certificate_templates')
        .update({ drive_folder_id: folder.id })
        .eq('id', template.id);
    }

    const results: Array<{
      studentId: string;
      fullName: string;
      email: string;
      driveOk: boolean;
      emailOk: boolean;
      error?: string;
    }> = [];

    const verifyBaseUrl =
      process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;

    for (const student of targets) {
      try {
        const verificationCode =
          student.verificationCode || generateVerificationCode();

        const pdfBuffer = await generateCertificatePdfBuffer({
          imageBase64,
          imageFormat,
          textTemplate: template.text_template,
          textYPercent: Number(template.text_y_percent),
          fontSize: Number(template.font_size),
          textColor: template.text_color,
          coverPlaceholder: Boolean(template.cover_placeholder),
          studentName: student.fullName,
          studentDni: student.dni,
          verificationCode,
          verifyBaseUrl,
        });

        const pdfFileName = `Certificado ${student.fullName}.pdf`;
        const uploaded = await uploadPdfToDrive({
          folderId: folder.id,
          fileName: pdfFileName,
          pdfBuffer,
        });

        let emailOk = false;
        let emailErrMsg = '';
        try {
          await sendWorkspaceEmail({
            toEmail: student.email,
            subject:
              'Felicitaciones..!! Ya tienes tu Certificado del Curso IA Esencia',
            textBody: `Hola, ${student.fullName}.
Esperamos te encuentres muy bien.

Nos contactamos con vos para darte una excelente noticia. Tu certificado del Curso Alfabetización en IA Esencia de la ${cohort.name} está listo y podés descargarlo ahora mismo. Felicitaciones.!
No te olvides de compartirlo en tus redes sociales.

Creemos que tu experiencia es un ejemplo para muchas personas que probablemente desean replicarla. Por ello, en caso que lo consideres pertinente, te invitamos a enviar una foto selfie junto a tu certificado, para promoverla junto a muchas más. La dirección de envío es coordinador.eidos@gmail.com. Pronto recibirás invitaciones a participar en nuevos cursos.
Un gran saludo.

Equipo de Coordinación
Cursos EIDOS GLOBAL
CECI San Juan
Dirección de Economía del Conocimiento
Gobierno de San Juan.`,
            htmlBody: `<div style="font-family:Arial,sans-serif;color:#1e293b;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;line-height:1.6;">
  <p style="margin:0 0 8px;">Hola, <strong>${student.fullName}</strong>.</p>
  <p style="margin:0 0 16px;">Esperamos te encuentres muy bien.</p>
  <p style="margin:0 0 8px;">Nos contactamos con vos para darte una excelente noticia. Tu certificado del Curso Alfabetización en IA Esencia de la <strong>${cohort.name}</strong> está listo y podés descargarlo ahora mismo. Felicitaciones.!</p>
  <p style="margin:0 0 16px;">No te olvides de compartirlo en tus redes sociales.</p>
  <p style="margin:0 0 16px;">Creemos que tu experiencia es un ejemplo para muchas personas que probablemente desean replicarla. Por ello, en caso que lo consideres pertinente, te invitamos a enviar una foto selfie junto a tu certificado, para promoverla junto a muchas más. La dirección de envío es <a href="mailto:coordinador.eidos@gmail.com" style="color:#2563eb;">coordinador.eidos@gmail.com</a>. Pronto recibirás invitaciones a participar en nuevos cursos.</p>
  <p style="margin:0 0 16px;">Un gran saludo.</p>
  <p style="margin:0;font-size:13px;color:#475569;">
    <strong>Equipo de Coordinación</strong><br/>
    Cursos EIDOS GLOBAL<br/>
    CECI San Juan<br/>
    Dirección de Economía del Conocimiento<br/>
    Gobierno de San Juan.
  </p>
</div>`,
            attachments: [
              {
                filename: pdfFileName,
                mimeType: 'application/pdf',
                contentBase64: pdfBuffer.toString('base64'),
              },
            ],
          });
          emailOk = true;
        } catch (mailErr) {
          emailErrMsg =
            mailErr instanceof Error ? mailErr.message : 'Error enviando email';
        }

        await db.from('certificate_issues').upsert(
          {
            cohort_id: cohort.id,
            student_id: student.studentId,
            drive_file_id: uploaded.id,
            drive_file_url: uploaded.webViewLink ?? null,
            email_sent: emailOk,
            issued_by: auth.user.id,
            issued_at: new Date().toISOString(),
            verification_code: verificationCode,
          },
          { onConflict: 'cohort_id,student_id' }
        );

        results.push({
          studentId: student.studentId,
          fullName: student.fullName,
          email: student.email,
          driveOk: true,
          emailOk,
          ...(emailErrMsg ? { error: emailErrMsg } : {}),
        });
      } catch (itemErr) {
        results.push({
          studentId: student.studentId,
          fullName: student.fullName,
          email: student.email,
          driveOk: false,
          emailOk: false,
          error:
            itemErr instanceof Error
              ? itemErr.message
              : 'Error generando certificado',
        });
      }
    }

    return NextResponse.json({
      ok: true,
      folderName,
      folderUrl: folder.webViewLink ?? null,
      issuedCount: results.filter((r) => r.driveOk).length,
      emailsSent: results.filter((r) => r.emailOk).length,
      results,
    });
  } catch (err) {
    console.error('POST /api/admin/certificates error:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Error inesperado procesando certificados.',
      },
      { status: 500 }
    );
  }
}
