import { NextResponse } from 'next/server';
import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { validatePassword } from '@/lib/password';
import { savePasswordToVault } from '@/lib/password-vault';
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

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const { data: caller } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (caller?.role !== 'coordinacion') {
      return NextResponse.json(
        { error: 'Solo Coordinación puede crear cuentas de profesores.' },
        { status: 403 }
      );
    }

    const {
      fullName,
      dni,
      email,
      phone,
      password,
      teachingSchedule,
      courseId,
      cohortId,
    } = await request.json();

    const cleanName = String(fullName ?? '').trim();
    const cleanDni = String(dni ?? '').trim();
    const cleanEmail = String(email ?? '').trim();
    const cleanPhone = String(phone ?? '').trim();

    if (cleanName.length < 2) {
      return NextResponse.json(
        { error: 'Ingresá el Nombre y Apellido del profesor.' },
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
        { error: 'Agregá al menos un día y horario de clase para el profesor.' },
        { status: 400 }
      );
    }

    const metadata = {
      full_name: cleanName,
      role: 'profesor',
      dni: cleanDni,
      phone: cleanPhone,
      teaching_schedule: slots,
      ...(cohortId ? { cohort_id: cohortId } : {}),
    };

    let createdUserId: string | null = null;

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
        return NextResponse.json({ error: createErr.message }, { status: 400 });
      }
      createdUserId = created.user?.id ?? null;

      if (createdUserId) {
        await admin
          .from('profiles')
          .update({
            dni: cleanDni,
            phone: cleanPhone,
            teaching_schedule: slots,
          })
          .eq('id', createdUserId);

        await savePasswordToVault(
          admin,
          createdUserId,
          String(password),
          user.id
        );

        if (courseId) {
          await admin.from('enrollments').upsert(
            {
              course_id: courseId,
              cohort_id: cohortId || null,
              user_id: createdUserId,
              role: 'profesor',
            },
            cohortId ? { onConflict: 'cohort_id,user_id' } : undefined
          );
        }
      }
    } else {
      // Fallback when SUPABASE_SERVICE_ROLE_KEY is not configured:
      // Use a stateless anon client so the coordinator's session is not overwritten.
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
        return NextResponse.json({ error: signUpErr.message }, { status: 400 });
      }
      createdUserId = signedUp.user?.id ?? null;
    }

    if (!createdUserId) {
      return NextResponse.json(
        { error: 'No se pudo obtener el ID del profesor creado.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      user: {
        id: createdUserId,
        full_name: cleanName,
        email: cleanEmail,
        role: 'profesor',
        dni: cleanDni,
        phone: cleanPhone,
        teaching_schedule: slots,
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Error interno al crear profesor.' },
      { status: 500 }
    );
  }
}
