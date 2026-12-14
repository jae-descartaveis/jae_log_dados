import { NextResponse } from 'next/server';
import type { SistemaSino } from '@/lib/agendamento/notificacoes';
import { listarNotificacoes, marcarLidas } from '@/lib/agendamento/notificacoesBanco';
import { supabaseAdmin, supabaseServidor, usuarioAgendamento, usuarioClientes, usuarioFiscal } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** ?sistema=fiscal (10/12/2026) ou ?sistema=clientes (14/12/2026); sem ele, o do Agendamento. */
async function acesso(req: Request) {
  const pedido = new URL(req.url).searchParams.get('sistema');
  const sistema: SistemaSino = pedido === 'fiscal' || pedido === 'clientes' ? pedido : 'agendamento';
  const usuario = sistema === 'fiscal' ? await usuarioFiscal() : sistema === 'clientes' ? await usuarioClientes() : await usuarioAgendamento();
  return { sistema, usuario };
}

/**
 * Sino do Agendamento e do Fiscal (07/12/2026; Fiscal em 10/12/2026):
 *   GET  ?sistema=                -> { notificacoes }  as 30 mais recentes de quem está logado no sistema (RLS: só as próprias)
 *   PATCH ?sistema= { id } ou { todas } -> { ok }      marca como lida(s); sempre só as da própria pessoa
 */
export async function GET(req: Request) {
  const { sistema, usuario } = await acesso(req);
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso a este sistema.' }, { status: 401 });
  try {
    return NextResponse.json({ notificacoes: await listarNotificacoes(await supabaseServidor(), usuario.id, sistema) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const { sistema, usuario } = await acesso(req);
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso a este sistema.' }, { status: 401 });
  try {
    const b = (await req.json()) as { id?: unknown; todas?: unknown };
    const id = Number.isInteger(b.id) && Number(b.id) > 0 ? Number(b.id) : null;
    if (!id && b.todas !== true) throw new Error('Informe a notificação.');
    await marcarLidas(supabaseAdmin(), usuario.id, id, sistema);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
