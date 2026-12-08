import type { SupabaseClient } from '@supabase/supabase-js';
import { getNexus } from '../agendamento/wms';
import type { Galpao } from './picking';
import { EMPENHADO, OCUPADO, VAZIO, type EnderecoMapa, type EstadoEndereco, type MapaPallets, type ProdutoEndereco, type ResumoMapa } from './pallets';

/**
 * Mapa de pallets (08/12/2026): lê a ocupação dos endereços do WMS Nexus e guarda no banco (porta única: a tela lê
 * do banco). Rota do WMS: nexus/v1/wms_endereco/portal?deposito=<galpão>&armazem=01&tipo=estoque, a mesma da tela
 * "Mapa de Pallets" do Nexus. Uma linha por produto em endereço; endereço vazio vem com o produto em branco.
 * Ocupado = saldo > 0; empenhado = ocupado com empenho > 0.
 */

interface LinhaPortal {
  rua?: string;
  predio?: string;
  nivel?: string;
  apto?: string;
  codEndereco?: string;
  codProduto?: string;
  descProduto?: string;
  um?: string;
  priorizacao?: string;
  saldo?: number | string;
  empenho?: number | string;
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const inteiro = (v: unknown) => (/^\d+$/.test(String(v ?? '').trim()) ? Number(String(v).trim()) : null);

/** Monta o resumo e as linhas de produto a partir da resposta do WMS. */
export function montarMapa(galpao: Galpao, linhas: LinhaPortal[]): { resumo: ResumoMapa; produtos: ProdutoEndereco[] } {
  const enderecos = new Map<string, { r: number; p: number; n: number; a: number; saldo: number; empenho: number; produtos: number }>();
  const produtos: ProdutoEndereco[] = [];
  const porProduto = new Map<string, { descricao: string; saldo: number; um: string }>();
  let ignoradas = 0;
  for (const l of linhas) {
    const [r, p, n, a] = [inteiro(l.rua), inteiro(l.predio), inteiro(l.nivel), inteiro(l.apto)];
    if (r === null || p === null || n === null || a === null) {
      ignoradas++;
      continue;
    }
    const k = `${r}-${p}-${n}-${a}`;
    const e = enderecos.get(k) ?? { r, p, n, a, saldo: 0, empenho: 0, produtos: 0 };
    enderecos.set(k, e);
    const codigo = String(l.codProduto ?? '').trim();
    if (!codigo) continue;
    const saldo = num(l.saldo);
    const empenho = num(l.empenho);
    e.saldo += saldo;
    e.empenho += empenho;
    e.produtos++;
    const descricao = String(l.descProduto ?? '').trim();
    const um = String(l.um ?? '').trim();
    produtos.push({ rua: r, predio: p, nivel: n, apto: a, codEndereco: String(l.codEndereco ?? '').trim(), codigo, descricao, um, priorizacao: String(l.priorizacao ?? '').trim(), saldo, empenho });
    const t = porProduto.get(codigo) ?? { descricao, saldo: 0, um };
    t.saldo += saldo;
    porProduto.set(codigo, t);
  }
  const lista = [...enderecos.values()].sort((x, y) => x.r - y.r || x.p - y.p || x.n - y.n || x.a - y.a);
  const estado = (e: { saldo: number; empenho: number }): EstadoEndereco => (e.saldo <= 0 ? VAZIO : e.empenho > 0 ? EMPENHADO : OCUPADO);
  const mapa: EnderecoMapa[] = lista.map((e) => [e.r, e.p, e.n, e.a, estado(e), e.produtos]);
  const ruas = new Map<number, { rua: number; total: number; ocupados: number }>();
  for (const e of lista) {
    const x = ruas.get(e.r) ?? { rua: e.r, total: 0, ocupados: 0 };
    x.total++;
    if (e.saldo > 0) x.ocupados++;
    ruas.set(e.r, x);
  }
  const ocupados = lista.filter((e) => e.saldo > 0).length;
  const resumo: ResumoMapa = {
    enderecos: lista.length,
    ocupados,
    empenhados: lista.filter((e) => e.saldo > 0 && e.empenho > 0).length,
    vagos: lista.length - ocupados,
    skus: [...porProduto.values()].filter((x) => x.saldo > 0).length,
    saldo: Math.round([...porProduto.values()].reduce((s, x) => s + x.saldo, 0) * 100) / 100,
    ruas: [...ruas.values()].sort((x, y) => x.rua - y.rua),
    mapa,
    top: [...porProduto.entries()]
      .filter(([, x]) => x.saldo > 0)
      .sort((x, y) => y[1].saldo - x[1].saldo)
      .slice(0, 10)
      .map(([codigo, x]) => ({ codigo, descricao: x.descricao, saldo: x.saldo, um: x.um })),
    ignoradas,
  };
  return { resumo, produtos };
}

/** Lê o galpão no WMS e troca a cópia do banco. sb precisa da chave secreta. Devolve o mapa e as linhas de produto. */
export async function lerWmsEGravar(
  sb: SupabaseClient,
  galpao: Galpao,
  lidoPor: string | null,
  modo: 'robo' | 'tela' = 'tela',
): Promise<{ mapa: MapaPallets; produtos: ProdutoEndereco[] }> {
  const t0 = Date.now();
  const j = await getNexus(sb, 'nexus/v1/wms_endereco/portal', { deposito: String(galpao), armazem: '01', tipo: 'estoque' }, { modo, limiteMs: 40_000 });
  const linhas = (Array.isArray(j) ? j : ((j as { data?: unknown; resultado?: unknown })?.data ?? (j as { resultado?: unknown })?.resultado)) as LinhaPortal[] | undefined;
  if (!Array.isArray(linhas) || !linhas.length) throw new Error(`O WMS não devolveu endereços do GP ${galpao}.`);
  const { resumo, produtos } = montarMapa(galpao, linhas);

  const { error: e1 } = await sb.from('est_wms_posicoes').delete().eq('galpao', galpao);
  if (e1) throw new Error(e1.message);
  for (let i = 0; i < produtos.length; i += 1000) {
    const { error } = await sb.from('est_wms_posicoes').insert(
      produtos.slice(i, i + 1000).map((x) => ({
        galpao,
        rua: x.rua,
        predio: x.predio,
        nivel: x.nivel,
        apto: x.apto,
        cod_endereco: x.codEndereco,
        codigo: x.codigo,
        descricao: x.descricao || null,
        um: x.um || null,
        priorizacao: x.priorizacao || null,
        saldo: x.saldo,
        empenho: x.empenho,
      })),
    );
    if (error) throw new Error(error.message);
  }
  const lidoEm = new Date().toISOString();
  const { error: e2 } = await sb.from('est_wms_mapas').upsert({ galpao, lido_em: lidoEm, lido_por: lidoPor, duracao_ms: Date.now() - t0, resumo });
  if (e2) throw new Error(e2.message);
  return { mapa: { galpao, lidoEm, lidoPor, resumo }, produtos };
}

export async function atualizarMapa(sb: SupabaseClient, galpao: Galpao, lidoPor: string | null, modo: 'robo' | 'tela' = 'tela'): Promise<MapaPallets> {
  return (await lerWmsEGravar(sb, galpao, lidoPor, modo)).mapa;
}

export async function lerMapa(sb: SupabaseClient, galpao: Galpao): Promise<MapaPallets | null> {
  const { data, error } = await sb.from('est_wms_mapas').select('galpao, lido_em, lido_por, resumo').eq('galpao', galpao).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { galpao, lidoEm: data.lido_em as string, lidoPor: (data.lido_por as string | null) ?? null, resumo: data.resumo as ResumoMapa } : null;
}

const linhaProduto = (x: Record<string, unknown>): ProdutoEndereco => ({
  rua: x.rua as number,
  predio: x.predio as number,
  nivel: x.nivel as number,
  apto: x.apto as number,
  codEndereco: x.cod_endereco as string,
  codigo: x.codigo as string,
  descricao: (x.descricao as string | null) ?? '',
  um: (x.um as string | null) ?? '',
  priorizacao: (x.priorizacao as string | null) ?? '',
  saldo: Number(x.saldo),
  empenho: Number(x.empenho),
});
const COLUNAS = 'rua, predio, nivel, apto, cod_endereco, codigo, descricao, um, priorizacao, saldo, empenho';

/** Produtos de um endereço. */
export async function produtosDoEndereco(sb: SupabaseClient, galpao: Galpao, e: { rua: number; predio: number; nivel: number; apto: number }) {
  const { data, error } = await sb
    .from('est_wms_posicoes')
    .select(COLUNAS)
    .match({ galpao, rua: e.rua, predio: e.predio, nivel: e.nivel, apto: e.apto })
    .order('saldo', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map(linhaProduto);
}

/** Saldo no WMS de cada produto, somando os endereços dos três galpões (última leitura de cada galpão). */
export async function totaisWms(sb: SupabaseClient, codigos: string[]): Promise<Record<string, { total: number; porGalpao: Record<string, number> }>> {
  const lista = [...new Set(codigos)].slice(0, 50);
  const saida: Record<string, { total: number; porGalpao: Record<string, number> }> = {};
  if (!lista.length) return saida;
  const { data, error } = await sb.from('est_wms_posicoes').select('galpao, codigo, saldo').in('codigo', lista).limit(20_000);
  if (error) throw new Error(error.message);
  for (const l of data ?? []) {
    const x = (saida[l.codigo] ??= { total: 0, porGalpao: {} });
    x.total += Number(l.saldo) || 0;
    x.porGalpao[l.galpao] = (x.porGalpao[l.galpao] ?? 0) + (Number(l.saldo) || 0);
  }
  return saida;
}

/** Endereços de um produto, pelo código (com ou sem hífen) ou por parte da descrição. Até 500 linhas. */
export async function buscarProduto(sb: SupabaseClient, galpao: Galpao, texto: string) {
  const t = texto.trim().replace(/[%,()]/g, ' ').trim();
  if (t.length < 2) return [];
  const digitos = t.replace(/\D/g, '');
  const codigo = /^\d{1,6}-?\d?$/.test(t) && digitos.length === 7 ? `${digitos.slice(0, 6)}-${digitos.slice(6)}` : null;
  let q = sb.from('est_wms_posicoes').select(COLUNAS).eq('galpao', galpao);
  q = codigo ? q.eq('codigo', codigo) : q.or(`codigo.ilike.%${t}%,descricao.ilike.%${t}%`);
  const { data, error } = await q.order('rua').order('predio').order('nivel').order('apto').limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map(linhaProduto);
}
