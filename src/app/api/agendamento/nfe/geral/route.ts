import { NextResponse } from 'next/server';
import { pedirBuscaNfe, ultimaSincronizacaoNfe, ultimoPedidoNfe } from '@/lib/agendamento/nfe';
import { supabaseAdmin, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * Botão "Buscar notas na contabilidade" (Agenda e Recebimento, 10/12/2026): a mesma sincronização dos horários
 * fixos, na hora. A API de NF-e não aceita conexões do servidor do site; por isso o POST só registra o pedido
 * em ag_nfe_pedidos (tipo 'geral') e o robô do computador da empresa atende em até 2 minutos.
 *   GET  -> { pedido, ultima }  (último pedido geral das últimas horas; última sincronização de qualquer origem)
 *   POST -> { pedido }          (pedido na fila; se já houver um aberto, devolve esse)
 */
export async function GET() {
  if (!(await usuarioAgendamento())) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  try {
    const sb = supabaseAdmin();
    const [pedido, ultima] = await Promise.all([ultimoPedidoNfe(sb, undefined), ultimaSincronizacaoNfe(sb)]);
    return NextResponse.json({ pedido, ultima }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST() {
  const u = await usuarioAgendamento();
  if (!u) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  if (u.papel === 'leitor') return NextResponse.json({ erro: 'Perfil leitor não pode pedir a busca.' }, { status: 403 });
  try {
    const pedido = await pedirBuscaNfe(supabaseAdmin(), undefined, u.nome || u.email);
    return NextResponse.json({ pedido }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
