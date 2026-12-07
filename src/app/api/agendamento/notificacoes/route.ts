import { NextResponse } from 'next/server';
import { listarNotificacoes, marcarLidas } from '@/lib/agendamento/notificacoesBanco';
import { supabaseAdmin, supabaseServidor, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * Sino do Agendamento (07/12/2026):
 *   GET                      -> { notificacoes }  as 30 mais recentes de quem está logado (RLS: só as próprias)
 *   PATCH { id } ou { todas } -> { ok }           marca como lida(s); sempre só as da própria pessoa
 */
export async function GET() {
  const usuario = await usuarioAgendamento();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  try {
    return NextResponse.json({ notificacoes: await listarNotificacoes(await supabaseServidor(), usuario.id) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const usuario = await usuarioAgendamento();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  try {
    const b = (await req.json()) as { id?: unknown; todas?: unknown };
    const id = Number.isInteger(b.id) && Number(b.id) > 0 ? Number(b.id) : null;
    if (!id && b.todas !== true) throw new Error('Informe a notificação.');
    await marcarLidas(supabaseAdmin(), usuario.id, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
