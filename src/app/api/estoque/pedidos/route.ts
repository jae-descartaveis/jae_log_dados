import { NextResponse } from 'next/server';
import { pedidosDoDia } from '@/lib/estoque/pedidosVendaBanco';
import { supabaseAdmin, usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const json = (x: unknown, status = 200) => NextResponse.json(x, { status, headers: { 'Cache-Control': 'no-store' } });
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Pedido de venda do Estoque (15/12/2026, migração 0072). Leitura para todo papel do Estoque.
 *   GET ?dia=AAAA-MM-DD[&atualizar=1][&versao=] -> RespostaPedidos  pedidos do dia de emissão (cópia do WMS, renovada no
 *                                     máximo 1 vez por minuto); com a versão que a tela já tem, vem sem pedidos se nada mudou
 * Papelaria = grupos de est_pv_parametros (padrão 125 PAPELARIA); sem tela para mudar (15/12/2026: o botão saiu).
 */
export async function GET(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return json({ erro: 'Sem acesso ao Estoque.' }, 401);
  const u = new URL(req.url).searchParams;
  try {
    const sb = supabaseAdmin();
    const dia = u.get('dia') ?? '';
    if (!DATA.test(dia)) return json({ erro: 'Dia inválido.' }, 400);
    return json(await pedidosDoDia(sb, dia, { atualizar: !!u.get('atualizar'), usuarioNome: usuario.nome || usuario.email, versao: u.get('versao') }));
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
}

