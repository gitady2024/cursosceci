import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  buildUserMetadata,
  validateRegistrationData,
  type RegistrationFormData,
} from '@/lib/registration-schema';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<RegistrationFormData>;

    const validationError = validateRegistrationData(body, {
      requirePassword: true,
    });
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    if (
      !process.env.SUPABASE_SERVICE_ROLE_KEY ||
      !process.env.NEXT_PUBLIC_SUPABASE_URL
    ) {
      return NextResponse.json({ fallback: true }, { status: 200 });
    }

    const formData = body as RegistrationFormData;
    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.createUser({
      email: formData.email.trim(),
      password: String(formData.password),
      email_confirm: true,
      user_metadata: buildUserMetadata(formData),
    });

    if (error) {
      const msg = error.message.toLowerCase().includes('already')
        ? 'Ya existe una cuenta registrada con este correo electrónico.'
        : error.message;
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    return NextResponse.json({
      instant: true,
      userId: data.user.id,
    });
  } catch {
    return NextResponse.json({ fallback: true }, { status: 200 });
  }
}
