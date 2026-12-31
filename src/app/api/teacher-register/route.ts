import { NextResponse } from 'next/server';
import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { validatePassword } from '@/lib/password';
import type { TeacherScheduleSlot } from '@/types/database';

const VALID_DAYS = new Set([
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
]);

const VALID_SCHEDULES = new Set([
  '10:00 a 12:00 hs.',
  '14:00 a 16:00 hs.',
  '18:00 a 20:00 hs.',
]);

function getServerSupabase() {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return createAdminClient();
  }
  return createSupabaseJsClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

interface InviteCheckRow {
  id: string;
  code: string;
  course_id: string | null;
  cohort_id: string | null;
  course_title: string | null;
  cohort_name: string | null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = (searchParams.get('code') ?? '').trim().toUpperCase();

  if (!code) {
    return NextResponse.json(
      { valid: false, error: 'Ingresá un código de invitación.' },
      { status: 400 }
    );
  }

  const supabase = getServerSupabase();
  const { data, error } = await supabase.rpc('check_teacher_invite', {
    p_code: code,
  });

  const invite = Array.isArray(data)
    ? (data[0] as InviteCheckRow | undefined)
    : undefined;

  if (error || !invite) {
    return NextResponse.json(
      {
        valid: false,
        error: 'El código es inválido, ya fue utilizado o fue revocado.',
      },
      { status: 404 }
    );
  }

  return NextResponse.json({
    valid: true,
    code: invite.code,
    courseTitle: invite.course_title,
    cohortName: invite.cohort_name,
  });
}

export async function POST(request: Request) {
  try {
    const {
      code,
      fullName,
      dni,
      email,
      phone,
      password,
      teachingSchedule,
    } = await request.json();

    const cleanCode = String(code ?? '').trim().toUpperCase();
    const cleanName = String(fullName ?? '').trim();
    const cleanDni = String(dni ?? '').trim();
    const cleanEmail = String(email ?? '').trim();
    const cleanPhone = String(phone ?? '').trim();

    if (!cleanCode) {
      return NextResponse.json(
        { error: 'Ingresá tu código de invitación.' },
        { status: 400 }
      );
    }

    if (cleanName.length < 2) {
      return NextResponse.json(
        { error: 'Ingresá tu Nombre y Apellido.' },
        { status: 400 }
      );
    }

    if (!/^\d{6,12}$/.test(cleanDni)) {
      return NextResponse.json(
        { error: 'Ingresá un DNI válido (solo números, sin puntos ni espacios).' },
        { status: 400 }
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json(
        { error: 'Ingresá un correo electrónico válido.' },
        { status: 400 }
      );
    }

    if (!/^\d{8,15}$/.test(cleanPhone)) {
      return NextResponse.json(
        { error: 'Ingresá un teléfono válido (solo números, sin espacios ni guiones).' },
        { status: 400 }
      );
    }

    const pwdError = validatePassword(String(password ?? ''));
    if (pwdError) {
      return NextResponse.json({ error: pwdError }, { status: 400 });
    }

    const slots: TeacherScheduleSlot[] = Array.isArray(teachingSchedule)
      ? teachingSchedule.filter(
          (s: TeacherScheduleSlot) =>
            s && VALID_DAYS.has(s.day) && VALID_SCHEDULES.has(s.schedule)
        )
      : [];

    if (slots.length === 0) {
      return NextResponse.json(
        { error: 'Agregá al menos un día y horario disponible para dar clases.' },
        { status: 400 }
      );
    }

    const supabase = getServerSupabase();
    const { data: inviteData, error: inviteErr } = await supabase.rpc(
      'check_teacher_invite',
      { p_code: cleanCode }
    );

    const invite = Array.isArray(inviteData)
      ? (inviteData[0] as InviteCheckRow | undefined)
      : undefined;

    if (inviteErr || !invite) {
      return NextResponse.json(
        { error: 'El código es inválido, ya fue utilizado o fue revocado.' },
        { status: 400 }
      );
    }

    const metadata = {
      full_name: cleanName,
      role: 'profesor',
      dni: cleanDni,
      phone: cleanPhone,
      teaching_schedule: slots,
      ...(invite.cohort_id ? { cohort_id: invite.cohort_id } : {}),
    };

    let createdUserId: string | null = null;
    let instant = false;

    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const admin = createAdminClient();
      const { data: created, error: createErr } =
        await admin.auth.admin.createUser({
          email: cleanEmail,
          password: String(password),
          email_confirm: true,
          user_metadata: metadata,
        });

      if (createErr) {
        const msg = createErr.message.toLowerCase().includes('already')
          ? 'Ya existe una cuenta registrada con este correo electrónico.'
          : createErr.message;
        return NextResponse.json({ error: msg }, { status: 400 });
      }
      createdUserId = created.user?.id ?? null;
      instant = true;

      if (createdUserId) {
        await admin
          .from('profiles')
          .update({
            dni: cleanDni,
            phone: cleanPhone,
            teaching_schedule: slots,
          })
          .eq('id', createdUserId);

        if (invite.course_id) {
          await admin.from('enrollments').upsert(
            {
              course_id: invite.course_id,
              cohort_id: invite.cohort_id || null,
              user_id: createdUserId,
              role: 'profesor',
            },
            invite.cohort_id ? { onConflict: 'cohort_id,user_id' } : undefined
          );
        }
      }
    } else {
      const anonClient = createSupabaseJsClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } }
      );

      const { data: signedUp, error: signUpErr } = await anonClient.auth.signUp({
        email: cleanEmail,
        password: String(password),
        options: { data: metadata },
      });

      if (signUpErr) {
        const msg = signUpErr.message.toLowerCase().includes('already')
          ? 'Ya existe una cuenta registrada con este correo electrónico.'
          : signUpErr.message;
        return NextResponse.json({ error: msg }, { status: 400 });
      }

      if (
        signedUp.user &&
        Array.isArray(signedUp.user.identities) &&
        signedUp.user.identities.length === 0
      ) {
        return NextResponse.json(
          { error: 'Ya existe una cuenta registrada con este correo electrónico.' },
          { status: 400 }
        );
      }

      createdUserId = signedUp.user?.id ?? null;
      instant = Boolean(signedUp.session);
    }

    if (!createdUserId) {
      return NextResponse.json(
        { error: 'No se pudo completar el registro del profesor.' },
        { status: 500 }
      );
    }

    await supabase.rpc('claim_teacher_invite', {
      p_code: cleanCode,
      p_user_id: createdUserId,
      p_email: cleanEmail,
    });

    return NextResponse.json({
      ok: true,
      instant,
      userId: createdUserId,
    });
  } catch {
    return NextResponse.json(
      { error: 'Error interno al registrar profesor.' },
      { status: 500 }
    );
  }
}
