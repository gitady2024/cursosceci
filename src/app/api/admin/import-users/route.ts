import { NextResponse } from 'next/server';
import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { generateSecurePassword } from '@/lib/password';
import {
  getActiveTeacherCapacities,
  normalizeDniPassword,
  pickNextTeacherFromSlots,
  type TeacherCapacitySlot,
} from '@/lib/teacher-assignment';
import { sendOnboardingEmail } from '@/lib/onboarding-email';
import { parseTeacherScheduleSlots } from '@/lib/teacher-schedule';
import { savePasswordToVault } from '@/lib/password-vault';

interface ImportRowInput {
  fullName: string;
  email: string;
  dni: string;
  phone?: string;
  department?: string;
  locality?: string;
  preferredDay?: string;
  preferredSchedule?: string;
  teacherEmail?: string;
}

interface ImportUsersPayload {
  role: 'profesor' | 'alumno';
  cohortId?: string | null;
  passwordMode: 'dni' | 'random';
  mustChangePassword?: boolean;
  activateInCohort?: boolean;
  autoAssignTeachers?: boolean;
  sendWelcomeEmail?: boolean;
  rows: ImportRowInput[];
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const { data: caller } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single<{ role: string }>();

    if (caller?.role !== 'coordinacion') {
      return NextResponse.json({ error: 'Solo Coordinación' }, { status: 403 });
    }

    const body = (await request.json()) as ImportUsersPayload;
    const role = body.role === 'profesor' ? 'profesor' : 'alumno';
    const cohortId = body.cohortId ?? null;
    const passwordMode = body.passwordMode === 'random' ? 'random' : 'dni';
    const mustChangePassword =
      passwordMode === 'dni' ? true : Boolean(body.mustChangePassword ?? true);
    const activateInCohort = Boolean(body.activateInCohort);
    const autoAssignTeachers = Boolean(body.autoAssignTeachers);
    const sendWelcomeEmail = Boolean(body.sendWelcomeEmail ?? true);
    const rows = Array.isArray(body.rows) ? body.rows : [];

    if (rows.length === 0) {
      return NextResponse.json(
        { error: 'No hay filas para importar.' },
        { status: 400 }
      );
    }

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      return NextResponse.json(
        { error: 'Falta configurar NEXT_PUBLIC_SUPABASE_URL en el servidor.' },
        { status: 500 }
      );
    }

    const hasServiceRole = Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    );
    const db = hasServiceRole ? createAdminClient() : supabase;
    const anonClient = createSupabaseJsClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
    const now = new Date().toISOString();

    // Load existing profiles for duplicate check and teacher lookup
    const { data: existingProfiles } = await supabase
      .from('profiles')
      .select('id, email, full_name, role');

    const profileByEmail = new Map(
      (existingProfiles ?? []).map((p) => [
        p.email.trim().toLowerCase(),
        p as { id: string; email: string; full_name: string; role: string },
      ])
    );

    let slots: TeacherCapacitySlot[] = [];
    if (role === 'alumno' && cohortId && autoAssignTeachers) {
      slots = await getActiveTeacherCapacities(cohortId, db);
    }

    const results: Array<{
      fullName: string;
      email: string;
      dni: string;
      initialPassword: string;
      assignedTeacherName: string;
      emailSent: boolean;
      status: 'created' | 'skipped' | 'error';
      message: string;
    }> = [];

    let created = 0;
    let skipped = 0;
    let errors = 0;

    for (const raw of rows) {
      const fullName = (raw.fullName ?? '').trim();
      const email = (raw.email ?? '').trim().toLowerCase();
      const dni = (raw.dni ?? '').trim();
      const phone = (raw.phone ?? '').trim();
      const department = (raw.department ?? '').trim();
      const locality = (raw.locality ?? '').trim();

      if (fullName.length < 2 || !email.includes('@')) {
        errors += 1;
        results.push({
          fullName,
          email,
          dni,
          initialPassword: '',
          assignedTeacherName: '',
          emailSent: false,
          status: 'error',
          message: 'Nombre o email inválido.',
        });
        continue;
      }

      const existing = profileByEmail.get(email);
      const teachingSlots =
        role === 'profesor'
          ? parseTeacherScheduleSlots(raw.preferredDay, raw.preferredSchedule)
          : [];

      if (existing) {
        // If importing teachers and they already exist, still register/activate them in cohort_teachers if requested
        if (role === 'profesor' && existing.role === 'profesor') {
          if (teachingSlots.length > 0) {
            await db
              .from('profiles')
              .update({ teaching_schedule: teachingSlots })
              .eq('id', existing.id);
          }
          if (cohortId) {
            await db.from('cohort_teachers').upsert(
              {
                cohort_id: cohortId,
                teacher_id: existing.id,
                is_active: activateInCohort,
                invited_at: now,
                activated_at: activateInCohort ? now : null,
                updated_at: now,
              },
              { onConflict: 'cohort_id,teacher_id' }
            );
          }
        }

        skipped += 1;
        results.push({
          fullName: existing.full_name || fullName,
          email,
          dni,
          initialPassword: '',
          assignedTeacherName: '',
          emailSent: false,
          status: 'skipped',
          message:
            role === 'profesor' && cohortId
              ? 'Ya existía en la plataforma (actualizado en cohorte).'
              : 'Ya existe una cuenta con este email.',
        });
        continue;
      }

      let initialPassword = '';
      if (passwordMode === 'dni') {
        const normalized = normalizeDniPassword(dni);
        if (!normalized) {
          errors += 1;
          results.push({
            fullName,
            email,
            dni,
            initialPassword: '',
            assignedTeacherName: '',
            emailSent: false,
            status: 'error',
            message:
              'DNI inválido para clave inicial (se requieren al menos 6 dígitos).',
          });
          continue;
        }
        initialPassword = normalized;
      } else {
        initialPassword = generateSecurePassword();
      }

      let assignedTeacherId: string | null = null;
      let assignedTeacherName = '';

      if (role === 'alumno') {
        const explicitTeacherEmail = (raw.teacherEmail ?? '')
          .trim()
          .toLowerCase();
        if (explicitTeacherEmail) {
          const explicitTeacher = profileByEmail.get(explicitTeacherEmail);
          if (explicitTeacher && explicitTeacher.role === 'profesor') {
            assignedTeacherId = explicitTeacher.id;
            assignedTeacherName = explicitTeacher.full_name;
            const slot = slots.find((s) => s.teacherId === explicitTeacher.id);
            if (slot) slot.currentCount += 1;
          }
        } else if (autoAssignTeachers && slots.length > 0) {
          const chosen = pickNextTeacherFromSlots(
            slots,
            raw.preferredDay,
            raw.preferredSchedule
          );
          if (chosen) {
            assignedTeacherId = chosen.teacherId;
            assignedTeacherName = chosen.teacherName;
          }
        }
      }

      const userMetadata = {
        full_name: fullName,
        role,
        dni: dni || null,
        phone: phone || null,
        department: department || null,
        locality: locality || null,
        preferred_day: (raw.preferredDay ?? '').trim() || null,
        preferred_schedule: (raw.preferredSchedule ?? '').trim() || null,
        ...(role === 'profesor' && teachingSlots.length > 0
          ? { teaching_schedule: teachingSlots }
          : {}),
        cohort_id: cohortId,
        must_change_password: mustChangePassword,
        ...(assignedTeacherId
          ? { assigned_teacher_id: assignedTeacherId }
          : {}),
      };

      let newUserId: string | null = null;
      let createErrMessage: string | null = null;

      let writeDb = db;
      if (hasServiceRole) {
        const admin = db as ReturnType<typeof createAdminClient>;
        const { data: createdUser, error: createErr } =
          await admin.auth.admin.createUser({
            email,
            password: initialPassword,
            email_confirm: true,
            user_metadata: userMetadata,
          });
        newUserId = createdUser?.user?.id ?? null;
        createErrMessage = createErr?.message ?? null;

        if (
          createErrMessage &&
          createErrMessage.toLowerCase().includes('bearer token')
        ) {
          const { data: signedUp, error: signUpErr } =
            await anonClient.auth.signUp({
              email,
              password: initialPassword,
              options: { data: userMetadata },
            });
          newUserId = signedUp?.user?.id ?? null;
          createErrMessage = signUpErr?.message ?? null;
          writeDb = supabase;
        }
      } else {
        const { data: signedUp, error: signUpErr } =
          await anonClient.auth.signUp({
            email,
            password: initialPassword,
            options: { data: userMetadata },
          });
        newUserId = signedUp?.user?.id ?? null;
        createErrMessage = signUpErr?.message ?? null;
      }

      if (createErrMessage || !newUserId) {
        const msg = createErrMessage ?? 'Error al crear usuario.';
        if (msg.toLowerCase().includes('already')) {
          skipped += 1;
          results.push({
            fullName,
            email,
            dni,
            initialPassword: '',
            assignedTeacherName: '',
            emailSent: false,
            status: 'skipped',
            message: 'Ya existe una cuenta con este email.',
          });
        } else {
          errors += 1;
          results.push({
            fullName,
            email,
            dni,
            initialPassword: '',
            assignedTeacherName: '',
            emailSent: false,
            status: 'error',
            message: msg,
          });
        }
        continue;
      }

      profileByEmail.set(email, {
        id: newUserId,
        email,
        full_name: fullName,
        role,
      });

      await savePasswordToVault(writeDb, newUserId, initialPassword, user.id);

      if (role === 'profesor' && teachingSlots.length > 0) {
        await writeDb
          .from('profiles')
          .update({ teaching_schedule: teachingSlots })
          .eq('id', newUserId);
      }

      if (role === 'profesor' && cohortId) {
        await writeDb.from('cohort_teachers').upsert(
          {
            cohort_id: cohortId,
            teacher_id: newUserId,
            is_active: activateInCohort,
            invited_at: now,
            activated_at: activateInCohort ? now : null,
            updated_at: now,
          },
          { onConflict: 'cohort_id,teacher_id' }
        );
      }

      let emailSent = false;
      let emailNote = '';
      if (sendWelcomeEmail) {
        const mailRes = await sendOnboardingEmail({
          toEmail: email,
          fullName,
          role,
          passwordMode,
          initialPassword,
          mustChangePassword,
          assignedTeacherName: assignedTeacherName || undefined,
        });
        emailSent = mailRes.sent;
        if (!mailRes.sent && mailRes.error) {
          emailNote = ` (Email no enviado: ${mailRes.error})`;
        }
      }

      created += 1;
      results.push({
        fullName,
        email,
        dni,
        initialPassword,
        assignedTeacherName,
        emailSent,
        status: 'created',
        message: `${
          mustChangePassword
            ? 'Creado (cambiará clave al ingresar)'
            : 'Creado correctamente'
        }${emailSent ? ' · Email enviado' : emailNote}`,
      });
    }

    return NextResponse.json({
      results,
      summary: { created, skipped, errors },
    });
  } catch (err) {
    console.error('Error in /api/admin/import-users:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Error inesperado al importar usuarios.',
      },
      { status: 500 }
    );
  }
}
