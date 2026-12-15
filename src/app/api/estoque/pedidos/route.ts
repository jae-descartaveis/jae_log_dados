import { NextResponse } from 'next/server';
import { gravarGruposPapelaria, listarGrupos, pedidosDoDia } from '@/lib/estoque/pedidosVendaBanco';
import { supabaseAdmin, usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const json = (x: unknown, status = 200) => NextResponse.json(x, { status, headers: { 'Cache-Control': 'no-store' } });
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Pedido de venda do Estoque (15/12/2026, migração 0072). Leitura para todo papel do Estoque.
 *   GET ?dia=AAAA-MM-DD[&atualizar=1][&versao=] -> RespostaPedidos  pedidos do dia de emissão (cópia do WMS, renovada no
 *                                     máximo 1 vez por minuto); com a versão que a tela já tem, vem sem pedidos se nada mudou
 *   GET ?grupos=1                     -> { grupos }        grupos do SIG com produtos (coleta do Compras), para escolher os de papelaria
 *   PUT { gruposPapelaria: number[] } -> { ok }            grupos que contam como papelaria (operador e administrador)
 */
export async function GET(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return json({ erro: 'Sem acesso ao Estoque.' }, 401);
  const u = new URL(req.url).searchParams;
  try {
    const sb = supabaseAdmin();
    if (u.get('grupos')) return json({ grupos: await listarGrupos(sb) });
    const dia = u.get('dia') ?? '';
    if (!DATA.test(dia)) return json({ erro: 'Dia inválido.' }, 400);
    return json(await pedidosDoDia(sb, dia, { atualizar: !!u.get('atualizar'), usuarioNome: usuario.nome || usuario.email, versao: u.get('versao') }));
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
}

export async function PUT(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return json({ erro: 'Sem acesso ao Estoque.' }, 401);
  if (usuario.papel === 'leitor') return json({ erro: 'Só o operador ou o administrador do Estoque altera os grupos de papelaria.' }, 403);
  const b = (await req.json().catch(() => ({}))) as { gruposPapelaria?: unknown };
  const grupos = Array.isArray(b.gruposPapelaria) ? [...new Set(b.gruposPapelaria.map(Number))].filter((n) => Number.isInteger(n) && n > 0) : [];
  if (!grupos.length) return json({ erro: 'Escolha pelo menos um grupo de papelaria.' }, 400);
  try {
    await gravarGruposPapelaria(supabaseAdmin(), grupos.sort((x, y) => x - y), usuario.nome || usuario.email);
    return json({ ok: true });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
}
