import { NextResponse } from 'next/server';
import { compararGalpao, criarNoWms, decidir, listarDivergencias } from '@/lib/estoque/divergenciasBanco';
import { ehGalpao } from '@/lib/estoque/picking';
import { supabaseAdmin, usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Divergências Picking (planilha) × WMS do Estoque (08/12/2026):
 *   GET [?galpao=85]                  -> { comparacoes, divergencias }  sem galpão: os três juntos
 *   POST ?galpao=85                   -> { comparacao }                 lê o WMS e compara (só quando alguém clica)
 *   PATCH ?id= { decisao, codigo? }   -> { ok }                         decisao: 'planilha' | 'wms' | 'criar_wms'
 * 'criar_wms' cria o endereço no cadastro do WMS (só "endereço não existe no WMS"; autorizado pelo usuário em 08/12/2026).
 * Leitura para todo papel do Estoque; comparar e decidir só operador e administrador.
 */
const json = (x: unknown, status = 200) => NextResponse.json(x, { status, headers: { 'Cache-Control': 'no-store' } });
const SEM_PERMISSAO = 'Só o operador ou o administrador do Estoque compara e decide divergências.';

export async function GET(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return json({ erro: 'Sem acesso ao Estoque.' }, 401);
  const g = new URL(req.url).searchParams.get('galpao');
  const galpao = g ? Number(g) : null;
  if (galpao !== null && !ehGalpao(galpao)) return json({ erro: 'Galpão inválido.' }, 400);
  try {
    return json(await listarDivergencias(supabaseAdmin(), galpao));
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
}

export async function POST(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return json({ erro: 'Sem acesso ao Estoque.' }, 401);
  if (usuario.papel === 'leitor') return json({ erro: SEM_PERMISSAO }, 403);
  const galpao = Number(new URL(req.url).searchParams.get('galpao'));
  if (!ehGalpao(galpao)) return json({ erro: 'Galpão inválido.' }, 400);
  try {
    return json({ comparacao: await compararGalpao(supabaseAdmin(), galpao, usuario.nome || usuario.email) });
  } catch (e) {
    return json({ erro: `Não foi possível comparar: ${e instanceof Error ? e.message : String(e)}` }, 502);
  }
}

export async function PATCH(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return json({ erro: 'Sem acesso ao Estoque.' }, 401);
  if (usuario.papel === 'leitor') return json({ erro: SEM_PERMISSAO }, 403);
  const id = Number(new URL(req.url).searchParams.get('id'));
  const b = (await req.json().catch(() => ({}))) as { decisao?: unknown; codigo?: unknown };
  if (!Number.isInteger(id) || (b.decisao !== 'planilha' && b.decisao !== 'wms' && b.decisao !== 'criar_wms')) return json({ erro: 'Pedido inválido.' }, 400);
  try {
    if (b.decisao === 'criar_wms') return json({ ok: true, resultado: await criarNoWms(supabaseAdmin(), id, { nome: usuario.nome || usuario.email }) });
    await decidir(supabaseAdmin(), id, b.decisao, { id: usuario.id, nome: usuario.nome || usuario.email }, typeof b.codigo === 'string' ? b.codigo : null);
    return json({ ok: true });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 400);
  }
}
