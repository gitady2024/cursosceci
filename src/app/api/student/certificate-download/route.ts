import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  generateCertificatePdfBuffer,
  generateVerificationCode,
} from '@/lib/certificate-pdf';
import { getStudentCertificateStatus } from '@/lib/student-certificate';

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('id, full_name, dni, role')
      .eq('id', user.id)
      .single<{
        id: string;
        full_name: string;
        dni?: string | null;
        role: string;
      }>();

    if (!profile || profile.role !== 'alumno') {
      return NextResponse.json(
        { error: 'El certificado es exclusivo de la cuenta del alumno.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const cohortId = searchParams.get('cohortId');
    if (!cohortId) {
      return NextResponse.json(
        { error: 'Falta cohortId.' },
        { status: 400 }
      );
    }

    const db =
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.NEXT_PUBLIC_SUPABASE_URL
        ? createAdminClient()
        : supabase;

    const { data: template } = await db
      .from('certificate_templates')
      .select(
        'course_id, image_path, text_template, text_y_percent, font_size, text_color, cover_placeholder'
      )
      .eq('cohort_id', cohortId)
      .maybeSingle<{
        course_id: string;
        image_path: string;
        text_template: string;
        text_y_percent: number;
        font_size: number;
        text_color: string;
        cover_placeholder: boolean;
      }>();

    if (!template?.image_path) {
      return NextResponse.json(
        { error: 'No se encontró el modelo de certificado.' },
        { status: 404 }
      );
    }

    const { data: issue } = await db
      .from('certificate_issues')
      .select('id, student_downloaded_at, verification_code')
      .eq('cohort_id', cohortId)
      .eq('student_id', profile.id)
      .maybeSingle<{
        id: string;
        student_downloaded_at?: string | null;
        verification_code?: string | null;
      }>();

    if (issue?.student_downloaded_at) {
      return NextResponse.json(
        {
          error:
            'Ya descargaste tu certificado anteriormente. Solo se permite una única descarga.',
        },
        { status: 403 }
      );
    }

    if (!issue) {
      const status = await getStudentCertificateStatus(
        supabase,
        cohortId,
        template.course_id,
        profile.id
      );
      if (!status?.available) {
        return NextResponse.json(
          { error: 'Todavía no cumplís todos los requisitos para descargar el certificado.' },
          { status: 403 }
        );
      }
    }

    const { data: imgBlob, error: dlErr } = await db.storage
      .from('course-resources')
      .download(template.image_path);

    if (dlErr || !imgBlob) {
      return NextResponse.json(
        { error: 'No se pudo cargar la imagen del certificado.' },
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

    const verificationCode =
      issue?.verification_code || generateVerificationCode();
    const verifyBaseUrl =
      process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;

    const pdfBuffer = await generateCertificatePdfBuffer({
      imageBase64,
      imageFormat,
      textTemplate: template.text_template,
      textYPercent: Number(template.text_y_percent),
      fontSize: Number(template.font_size),
      textColor: template.text_color,
      coverPlaceholder: Boolean(template.cover_placeholder),
      studentName: profile.full_name,
      studentDni: profile.dni,
      verificationCode,
      verifyBaseUrl,
    });

    // Atomically mark as downloaded once
    const now = new Date().toISOString();
    if (issue) {
      const { data: claimed, error: claimErr } = await db
        .from('certificate_issues')
        .update({ student_downloaded_at: now })
        .eq('id', issue.id)
        .is('student_downloaded_at', null)
        .select('id')
        .maybeSingle();

      if (claimErr || !claimed) {
        return NextResponse.json(
          {
            error:
              'El certificado ya fue descargado. Solo se permite una única descarga.',
          },
          { status: 403 }
        );
      }
    } else {
      const { error: insertErr } = await db.from('certificate_issues').insert({
        cohort_id: cohortId,
        student_id: profile.id,
        email_sent: false,
        issued_at: now,
        student_downloaded_at: now,
        verification_code: verificationCode,
      });
      if (insertErr) {
        return NextResponse.json(
          {
            error:
              'El certificado ya fue descargado. Solo se permite una única descarga.',
          },
          { status: 403 }
        );
      }
    }

    const safeFileName = `Certificado ${profile.full_name}.pdf`.replace(
      /["\r\n]/g,
      ''
    );

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${safeFileName}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('GET /api/student/certificate-download error:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Error al descargar el certificado.',
      },
      { status: 500 }
    );
  }
}
