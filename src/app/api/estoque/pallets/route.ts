import { NextResponse } from 'next/server';
import { VALIDADE_MAPA_MS } from '@/lib/estoque/pallets';
import { atualizarMapa, buscarProduto, lerMapa, produtosDoEndereco, totaisWms } from '@/lib/estoque/palletsBanco';
import { ehGalpao } from '@/lib/estoque/picking';
import { listarPicking } from '@/lib/estoque/pickingBanco';
import { supabaseAdmin, usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Mapa de pallets do Estoque (08/12/2026). Leitura para todo papel do Estoque; o WMS só é lido pelo POST e pelo robô
 * de hora em hora (scripts/estoque/wms-mapa.ts).
 *   GET ?galpao=85                              -> { mapa, picking }   mapa do WMS + o Picking do sistema por cima
 *   GET ?totais=001260-2,000479-0               -> { totais }          saldo no WMS por produto, somando os três galpões
 *   GET ?galpao=85&endereco=52-16-0-1           -> { produtos }        produtos do endereço (rua-prédio-nível-apto)
 *   GET ?galpao=85&produto=texto                -> { produtos }        endereços do produto (código ou descrição)
 *   POST ?galpao=85                             -> { mapa }            lê o WMS de novo e troca a cópia do banco
 * O POST não lê de novo se a última leitura tem menos de 1 minuto (duas telas abrindo juntas).
 */
const json = (x: unknown, status = 200) => NextResponse.json(x, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return json({ erro: 'Sem acesso ao Estoque.' }, 401);
  const q = new URL(req.url).searchParams;
  const totais = q.get('totais');
  if (totais !== null) {
    try {
      return json({ totais: await totaisWms(supabaseAdmin(), totais.split(',').map((x) => x.trim()).filter(Boolean)) });
    } catch (e) {
      return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
    }
  }
  const galpao = Number(q.get('galpao'));
  if (!ehGalpao(galpao)) return json({ erro: 'Galpão inválido.' }, 400);
  const sb = supabaseAdmin();
  try {
    const endereco = q.get('endereco');
    if (endereco) {
      const [rua, predio, nivel, apto] = endereco.split('-').map(Number);
      if ([rua, predio, nivel, apto].some((n) => !Number.isInteger(n))) return json({ erro: 'Endereço inválido.' }, 400);
      return json({ produtos: await produtosDoEndereco(sb, galpao, { rua, predio, nivel, apto }) });
    }
    const produto = q.get('produto');
    if (produto !== null) return json({ produtos: await buscarProduto(sb, galpao, produto) });
    const [mapa, picking] = await Promise.all([lerMapa(sb, galpao), listarPicking(sb, galpao)]);
    return json({
      mapa,
      picking: picking.map((p) => ({ rua: p.rua, predio: p.predio, nivel: p.nivel, apto: p.apto, codigo: p.codigo, descricao: p.produto?.descricao ?? null })),
      validadeMs: VALIDADE_MAPA_MS,
    });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
}

export async function POST(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return json({ erro: 'Sem acesso ao Estoque.' }, 401);
  const galpao = Number(new URL(req.url).searchParams.get('galpao'));
  if (!ehGalpao(galpao)) return json({ erro: 'Galpão inválido.' }, 400);
  const sb = supabaseAdmin();
  try {
    const atual = await lerMapa(sb, galpao);
    if (atual && Date.now() - new Date(atual.lidoEm).getTime() < 60_000) return json({ mapa: atual });
    return json({ mapa: await atualizarMapa(sb, galpao, usuario.nome || usuario.email) });
  } catch (e) {
    return json({ erro: `Não foi possível ler o WMS: ${e instanceof Error ? e.message : String(e)}` }, 502);
  }
}
