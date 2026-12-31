import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateInviteCode(): string {
  const bytes = crypto.randomBytes(8);
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i++) {
    part1 += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    part2 += CODE_ALPHABET[bytes[i + 4] % CODE_ALPHABET.length];
  }
  return `PROF-${part1}-${part2}`;
}

async function requireCoordinacion() {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (!userId) {
    return { supabase, userId: null, error: NextResponse.json({ error: 'No autenticado' }, { status: 401 }) };
  }

  const { data: caller } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .single();

  if (caller?.role !== 'coordinacion') {
    return {
      supabase,
      userId: null,
      error: NextResponse.json(
        { error: 'Solo Coordinación puede gestionar códigos de profesor.' },
        { status: 403 }
      ),
    };
  }

  return { supabase, userId, error: null };
}

export async function GET() {
  const { supabase, error } = await requireCoordinacion();
  if (error) return error;

  const { data, error: fetchErr } = await supabase
    .from('teacher_invites')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 400 });
  }

  return NextResponse.json({ invites: data ?? [] });
}

export async function POST(request: Request) {
  const { supabase, userId, error } = await requireCoordinacion();
  if (error || !userId) return error!;

  try {
    const body = await request.json();
    const rawCount = Number(body.count ?? 1);
    const count = Math.min(Math.max(Number.isFinite(rawCount) ? Math.floor(rawCount) : 1, 1), 100);
    const courseId = body.courseId ? String(body.courseId) : null;
    const cohortId = body.cohortId ? String(body.cohortId) : null;
    const label = body.label ? String(body.label).trim() || null : null;

    const rows = Array.from({ length: count }, (_, idx) => ({
      code: generateInviteCode(),
      course_id: courseId,
      cohort_id: cohortId,
      label: label ? (count > 1 ? `${label} #${idx + 1}` : label) : null,
      created_by: userId,
    }));

    const { data, error: insertErr } = await supabase
      .from('teacher_invites')
      .insert(rows)
      .select('*');

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 400 });
    }

    return NextResponse.json({ invites: data ?? [] });
  } catch {
    return NextResponse.json(
      { error: 'Error interno al generar códigos.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const { supabase, error } = await requireCoordinacion();
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: 'Falta el ID del código.' }, { status: 400 });
  }

  const { error: updateErr } = await supabase
    .from('teacher_invites')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .is('used_at', null);

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
