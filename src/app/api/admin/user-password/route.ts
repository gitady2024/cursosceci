import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { generateSecurePassword, validatePassword } from '@/lib/password';
import {
  getPasswordFromVault,
  savePasswordToVault,
} from '@/lib/password-vault';
import { sendAdminPasswordChangeEmail } from '@/lib/onboarding-email';

async function requireCoordinacion() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: 'No autorizado', status: 401 as const };
  }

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

export async function GET(request: Request) {
  try {
    const auth = await requireCoordinacion();
    if ('error' in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    if (!userId) {
      return NextResponse.json({ error: 'Falta userId.' }, { status: 400 });
    }

    const vault = await getPasswordFromVault(auth.db, userId);
    return NextResponse.json(vault);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo consultar la contraseña.',
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireCoordinacion();
    if ('error' in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    if (
      !process.env.SUPABASE_SERVICE_ROLE_KEY ||
      !process.env.NEXT_PUBLIC_SUPABASE_URL
    ) {
      return NextResponse.json(
        {
          error:
            'Falta configurar SUPABASE_SERVICE_ROLE_KEY en el servidor para cambiar claves de otros usuarios.',
        },
        { status: 500 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      userId?: string;
      newPassword?: string;
    };

    const targetUserId = String(body.userId ?? '').trim();
    if (!targetUserId) {
      return NextResponse.json({ error: 'Falta userId.' }, { status: 400 });
    }

    const newPassword = body.newPassword
      ? String(body.newPassword)
      : generateSecurePassword();

    const pwdError = validatePassword(newPassword);
    if (pwdError) {
      return NextResponse.json({ error: pwdError }, { status: 400 });
    }

    const admin = createAdminClient();

    const { data: targetProfile } = await admin
      .from('profiles')
      .select('id, full_name, email, role')
      .eq('id', targetUserId)
      .single<{
        id: string;
        full_name: string;
        email: string;
        role: 'profesor' | 'alumno' | 'coordinacion';
      }>();

    if (!targetProfile) {
      return NextResponse.json(
        { error: 'Usuario no encontrado.' },
        { status: 404 }
      );
    }

    const { data: existingAuthUser } =
      await admin.auth.admin.getUserById(targetUserId);

    const { error: authErr } = await admin.auth.admin.updateUserById(
      targetUserId,
      {
        password: newPassword,
        user_metadata: {
          ...(existingAuthUser?.user?.user_metadata ?? {}),
          must_change_password: true,
        },
      }
    );

    if (authErr) {
      return NextResponse.json({ error: authErr.message }, { status: 400 });
    }

    await admin
      .from('profiles')
      .update({ must_change_password: true })
      .eq('id', targetUserId);

    await savePasswordToVault(admin, targetUserId, newPassword, auth.user.id);

    const emailRes = await sendAdminPasswordChangeEmail({
      toEmail: targetProfile.email,
      fullName: targetProfile.full_name,
      role: targetProfile.role,
      temporaryPassword: newPassword,
    });

    return NextResponse.json({
      ok: true,
      password: newPassword,
      emailSent: emailRes.sent,
      emailError: emailRes.error ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Error al actualizar la contraseña.',
      },
      { status: 500 }
    );
  }
}
