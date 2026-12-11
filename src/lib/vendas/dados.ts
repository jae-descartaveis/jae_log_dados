import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { chaveEquipe, NAO_CADASTRADA, situacao, type Cat, type DiasUteis, type MembroEquipe, type Metas, type Situacao, type ValorMeta } from './regras';
import type { Visao } from './visao';

/**
 * Vendas (11/12/2026): monta a base de uma tela a partir do banco (função vd_base_mes, migração 0057), já recortada
 * pela visão da pessoa. Gerente recebe só a própria gerência (e as linhas de acompanhamento dela); supervisora, só a
 * própria supervisão. O recorte é feito aqui, no servidor: o navegador não recebe números de fora da visão.
 */

/** Vendedora como aparece nas telas: nome (o da planilha, se casou), supervisão, gerência. */
export interface VendedoraBase extends MembroEquipe {
  /** Aparece na aba desta gerência só para acompanhamento, fora do total (ANAMARIA2 na Lisandra). */
  acompanha?: string;
}

export interface BaseVendas {
  mes: string;
  hoje: string;
  /** Última nota do mês (Painel) e último dia antes de hoje (Parcial e "Venda de ontem"). */
  ate: string | null;
  ontem: string | null;
  du: DiasUteis;
  /** Início do histórico de clientes (para o texto da regra de novos e recuperados). */
  desde: string | null;
  visao: Visao;
  vend: VendedoraBase[];
  /** [vendedora, categoria, venda, custo, notas] no mês. */
  f: [number, Cat, number, number, number][];
  /** [vendedora, categoria, venda] antes de hoje (Parcial: o faturado não inclui as notas de hoje). */
  fh: [number, Cat, number][];
  /** [vendedora, cliente, situação Total, Papel, Padrão, venda total] no mês. */
  c: [number, number, Situacao, Situacao, Situacao, number][];
  /** Clientes: [código, razão social]. */
  cli: [number, string][];
  /** Carteira de cada vendedora (índices em cli). */
  cart: number[][];
  /** Venda do último dia antes de hoje: [vendedora, categoria, venda, custo] e positivação [vendedora, cliente, recorte]. */
  of: [number, Cat, number, number][];
  op: [number, number, 'T' | Cat][];
  metas: Metas;
  /** Vendedoras com venda que não estão na planilha de equipes. */
  naoCadastradas: string[];
}

type Bruto = {
  ate: string | null;
  ontem: string | null;
  desde: string | null;
  f: [string, Cat, number, number, number][];
  fh: [string, Cat, number][];
  c: [string, number, Cat, number][];
  cli: [number, string | null][];
  h: [number, 'T' | Cat, string][];
  of: [string, Cat, number, number][];
  op: [string, number, 'T' | Cat][];
  cart: [string, number, string | null][];
  dias: [string, boolean][];
};

export async function metasDoMes(sb: SupabaseClient, mes: string): Promise<Metas> {
  const [{ data: metas, error: e1 }, { data: mk, error: e2 }] = await Promise.all([
    sb.from('vd_metas').select('nivel, chave, meta_padrao, meta_papel').eq('mes', mes),
    sb.from('vd_metas_markup').select('categoria, markup').eq('mes', mes),
  ]);
  if (e1) throw new Error(`vd_metas: ${e1.message}`);
  if (e2) throw new Error(`vd_metas_markup: ${e2.message}`);
  const r: Metas = { gerencia: {}, supervisao: {}, vendedora: {}, markup: { S: 0.65, P: 0.3 } };
  for (const m of metas ?? []) {
    const v: ValorMeta = { S: Number(m.meta_padrao), P: Number(m.meta_papel) };
    (r[m.nivel as 'gerencia' | 'supervisao' | 'vendedora'] as Record<string, ValorMeta>)[m.chave as string] = v;
  }
  for (const x of mk ?? []) r.markup[x.categoria as Cat] = Number(x.markup);
  return r;
}

export async function equipes(sb: SupabaseClient) {
  const { data, error } = await sb.from('vd_equipes').select('vendedora, supervisao, gerencia, acompanha_gerencia');
  if (error) throw new Error(`vd_equipes: ${error.message}`);
  const r: Record<string, { s: string; g: string; acompanha: string | null }> = {};
  for (const e of data ?? []) r[e.vendedora as string] = { s: e.supervisao as string, g: e.gerencia as string, acompanha: (e.acompanha_gerencia as string | null) ?? null };
  return r;
}

/** A vendedora entra na visão? (gerente: a gerência ou o acompanhamento dela; supervisora: a supervisão). */
export const naVisao = (v: VendedoraBase, visao: Visao) =>
  visao.tipo === 'todas' || (visao.tipo === 'gerencia' ? v.g === visao.nome || v.acompanha === visao.nome : v.s === visao.nome);

export async function carregarBase(sb: SupabaseClient, mes: string, hoje: string, visao: Visao): Promise<BaseVendas> {
  const [{ data, error }, metas, eq] = await Promise.all([sb.rpc('vd_base_mes', { p_mes: mes, p_hoje: hoje }), metasDoMes(sb, mes), equipes(sb)]);
  if (error) throw new Error(`vd_base_mes: ${error.message}`);
  const b = data as Bruto;

  // Vendedoras: as com venda no mês e as com meta individual (aparecem mesmo sem venda, com R$ 0).
  const idx = new Map<string, number>();
  const vend: VendedoraBase[] = [];
  const naoCad = new Set<string>();
  const vi = (nomeSig: string) => {
    const k = chaveEquipe(nomeSig, eq) ?? nomeSig;
    let i = idx.get(k);
    if (i === undefined) {
      const t = eq[k];
      if (!t) naoCad.add(k);
      i = vend.push({ n: k, s: t?.s ?? NAO_CADASTRADA, g: t?.g ?? NAO_CADASTRADA, ...(t?.acompanha ? { acompanha: t.acompanha } : {}) }) - 1;
      idx.set(k, i);
      idx.set(nomeSig, i);
    }
    return i;
  };
  for (const r of b.f) vi(r[0]);
  for (const n of Object.keys(metas.vendedora)) if (eq[n]) vi(n);

  // Clientes do mês, classificados por vendedora.
  const hist = new Map(b.h.map(([cli, cat, m]) => [`${cli}|${cat}`, m]));
  const porVC = new Map<string, { v: number; cli: number; S: number; P: number }>();
  for (const [vn, cli, cat, venda] of b.c) {
    const k = `${vi(vn)}|${cli}`;
    const o = porVC.get(k) ?? { v: vi(vn), cli, S: 0, P: 0 };
    o[cat] += Number(venda);
    porVC.set(k, o);
  }
  const cliIdx = new Map<number, number>();
  const cli: [number, string][] = [];
  const ci = (cod: number, nome: string | null) => {
    let i = cliIdx.get(cod);
    if (i === undefined) {
      i = cli.push([cod, nome ?? '']) - 1;
      cliIdx.set(cod, i);
    } else if (!cli[i][1] && nome) cli[i][1] = nome;
    return i;
  };
  for (const [cod, nome] of b.cli) ci(cod, nome);
  const ult = (cod: number, k: 'T' | Cat) => hist.get(`${cod}|${k}`) ?? null;
  const c: BaseVendas['c'] = [...porVC.values()].map((o) => [
    o.v,
    ci(o.cli, null),
    situacao(o.S + o.P, ult(o.cli, 'T'), mes),
    situacao(o.P, ult(o.cli, 'P'), mes),
    situacao(o.S, ult(o.cli, 'S'), mes),
    Math.round((o.S + o.P) * 100) / 100,
  ]);

  // Carteira: só das vendedoras que aparecem no painel (com venda ou meta).
  const cart: number[][] = [];
  for (const [vn, cod, razao] of b.cart) {
    const k = chaveEquipe(vn, eq) ?? vn;
    const i = idx.get(k) ?? idx.get(vn);
    if (i === undefined) continue;
    (cart[i] ??= []).push(ci(cod, razao));
  }

  // Dias úteis do calendário (tela Parâmetros).
  const uteis = b.dias.filter(([, u]) => u).map(([d]) => d);
  const du: DiasUteis = {
    tot: uteis.length,
    pas: b.ate ? uteis.filter((d) => d <= b.ate!).length : 0,
    antesDeHoje: uteis.filter((d) => d < hoje).length,
  };

  const base: BaseVendas = {
    mes,
    hoje,
    ate: b.ate,
    ontem: b.ontem,
    du,
    desde: b.desde,
    visao,
    vend,
    f: b.f.map(([vn, cat, v, cu, n]) => [vi(vn), cat, Number(v), Number(cu), Number(n)]),
    fh: b.fh.map(([vn, cat, v]) => [vi(vn), cat, Number(v)]),
    c,
    cli,
    cart,
    of: b.of.map(([vn, cat, v, cu]) => [vi(vn), cat, Number(v), Number(cu)]),
    op: b.op.map(([vn, cod, k]) => [vi(vn), ci(cod, null), k]),
    metas,
    naoCadastradas: [...naoCad].sort(),
  };
  return visao.tipo === 'todas' ? base : recortar(base, visao);
}

/** Tira da base tudo que está fora da visão (reindexa vendedoras e clientes). */
function recortar(b: BaseVendas, visao: Visao): BaseVendas {
  const mapaV = new Map<number, number>();
  const vend: VendedoraBase[] = [];
  b.vend.forEach((v, i) => {
    if (naVisao(v, visao)) mapaV.set(i, vend.push(v) - 1);
  });
  const mapaC = new Map<number, number>();
  const cli: [number, string][] = [];
  const nc = (i: number) => {
    let j = mapaC.get(i);
    if (j === undefined) mapaC.set(i, (j = cli.push(b.cli[i]) - 1));
    return j;
  };
  const tem = (i: number) => mapaV.has(i);
  const nv = (i: number) => mapaV.get(i)!;
  // Metas: só as da própria gerência/supervisão e das vendedoras da visão.
  const nomes = new Set(vend.map((v) => v.n));
  const metas: Metas = {
    markup: b.metas.markup,
    gerencia: Object.fromEntries(Object.entries(b.metas.gerencia).filter(([g]) => vend.some((v) => v.g === g))),
    supervisao: Object.fromEntries(Object.entries(b.metas.supervisao).filter(([k]) => vend.some((v) => `${v.g}|${v.s}` === k))),
    vendedora: Object.fromEntries(Object.entries(b.metas.vendedora).filter(([n]) => nomes.has(n))),
  };
  if (visao.tipo === 'supervisao') metas.gerencia = {};
  const cart: number[][] = [];
  b.cart.forEach((l, i) => {
    if (l && tem(i)) cart[nv(i)] = l.map(nc);
  });
  return {
    ...b,
    vend,
    f: b.f.filter((r) => tem(r[0])).map((r) => [nv(r[0]), r[1], r[2], r[3], r[4]]),
    fh: b.fh.filter((r) => tem(r[0])).map((r) => [nv(r[0]), r[1], r[2]]),
    c: b.c.filter((r) => tem(r[0])).map((r) => [nv(r[0]), nc(r[1]), r[2], r[3], r[4], r[5]]),
    of: b.of.filter((r) => tem(r[0])).map((r) => [nv(r[0]), r[1], r[2], r[3]]),
    op: b.op.filter((r) => tem(r[0])).map((r) => [nv(r[0]), nc(r[1]), r[2]]),
    cart,
    cli,
    metas,
    naoCadastradas: [],
  };
}
