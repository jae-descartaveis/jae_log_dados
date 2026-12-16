import { NextResponse } from 'next/server';
import { supabaseAdmin, usuarioVendas } from '@/lib/supabase/servidor';
import { equipes, naVisao } from '@/lib/vendas/dados';
import { lerPedidosHoje, type PedidosHoje } from '@/lib/vendas/pedidos';
import { chaveEquipe, NAO_CADASTRADA } from '@/lib/vendas/regras';
import { visaoDe } from '@/lib/vendas/visao';

export const dynamic = 'force-dynamic';
// Primeira leitura do dia: centenas de pedidos, 8 consultas de itens ao mesmo tempo, mais as notas do dia (gerencial).
export const maxDuration = 300;

/**
 * Pedidos de hoje para a Parcial (11/12/2026). Uma leitura serve a todos por 60 s (várias pessoas clicando em
 * Atualizar ao mesmo tempo não multiplicam as consultas ao SIG). A resposta sai recortada pela visão de quem pede.
 */
let ultima: { em: number; dados: Promise<PedidosHoje> } | null = null;

export async function GET(req: Request) {
  const u = await usuarioVendas();
  if (!u) return NextResponse.json({ erro: 'Sem acesso ao Vendas.' }, { status: 403 });
  const visao = visaoDe(u);
  if (!visao) return NextResponse.json({ erro: 'Sua visão no Vendas não foi definida. Peça ao administrador.' }, { status: 403 });
  const forcar = new URL(req.url).searchParams.has('agora');
  const sb = supabaseAdmin();
  try {
    if (!ultima || Date.now() - ultima.em > (forcar ? 15_000 : 60_000)) {
      const dados = lerPedidosHoje(sb);
      ultima = { em: Date.now(), dados };
      dados.catch(() => (ultima = null));
    }
    const p = await ultima.dados;
    if (visao.tipo === 'todas') return NextResponse.json(p);
    const eq = await equipes(sb);
    const ve = (n: string) => {
      const k = chaveEquipe(n, eq);
      const t = k ? eq[k] : null;
      return naVisao({ n: k ?? n, s: t?.s ?? NAO_CADASTRADA, g: t?.g ?? NAO_CADASTRADA, acompanha: t?.acompanha ?? undefined }, visao);
    };
    const recorte = (m: PedidosHoje['porVendedora']) => Object.fromEntries(Object.entries(m).filter(([n]) => ve(n)));
    const porVendedora = recorte(p.porVendedora);
    const faturados = recorte(p.faturados);
    const conta = (m: PedidosHoje['porVendedora']) => Object.values(m).reduce((a, v) => a + v[2], 0);
    return NextResponse.json({ ...p, pedidos: conta(porVendedora), notas: conta(faturados), semItens: 0, antigos: 0, porVendedora, faturados });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
