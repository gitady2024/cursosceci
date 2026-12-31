import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isGoogleWorkspaceConfigured } from '@/lib/google-workspace';
import { sendClassMeetEmails } from '@/lib/class-notifications';

export async function POST(request: Request) {
  try {
    if (!isGoogleWorkspaceConfigured()) {
      return NextResponse.json(
        {
          error:
            'Falta configurar GOOGLE_SERVICE_ACCOUNT_EMAIL y GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.',
        },
        { status: 503 }
      );
    }

    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;

    if (!userId) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const { data: caller } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single();

    if (caller?.role !== 'coordinacion' && caller?.role !== 'profesor') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }

    const body = (await request.json()) as { moduleId?: string };
    if (!body.moduleId) {
      return NextResponse.json(
        { error: 'Se requiere moduleId.' },
        { status: 400 }
      );
    }

    if (caller.role === 'profesor') {
      const { data: mod } = await supabase
        .from('modules')
        .select('teacher_id')
        .eq('id', body.moduleId)
        .single();
      if (mod?.teacher_id !== userId) {
        return NextResponse.json(
          { error: 'Sin permiso sobre esta clase.' },
          { status: 403 }
        );
      }
    }

    const result = await sendClassMeetEmails({
      supabase,
      moduleId: body.moduleId,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Error interno al enviar los emails.',
      },
      { status: 500 }
    );
  }
}
