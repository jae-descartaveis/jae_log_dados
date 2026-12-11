import type { BaseVendas, VendedoraBase } from './dados';
import { metaDoRecorte, type Recorte, type ResultadoMeta } from './regras';

/**
 * Vendas (11/12/2026): somas das telas a partir da base (port do agg / metaOf do artefato "Vendas · Jae
 * Descartáveis"). Roda no navegador; a base já chega recortada pela visão da pessoa.
 */

export interface Bloco {
  /** Realizado (venda líquida: devoluções negativas). */
  v: number;
  c: number;
  notas: number;
  /** Clientes atendidos, novos e recuperados (códigos). */
  a: Set<number>;
  nw: Set<number>;
  rc: Set<number>;
  mk: number | null;
  mg: number | null;
}
export type Trio = Record<Recorte, Bloco>;
export const RECORTES: Recorte[] = ['T', 'P', 'S'];

const novo = (): Bloco => ({ v: 0, c: 0, notas: 0, a: new Set(), nw: new Set(), rc: new Set(), mk: null, mg: null });
const trio = (): Trio => ({ T: novo(), P: novo(), S: novo() });
function fechar(o: Bloco) {
  o.mk = o.c > 0 ? o.v / o.c - 1 : null;
  o.mg = o.v > 0 ? 1 - o.c / o.v : null;
  return o;
}

/** Soma por chave (gerência, supervisão, vendedora ou tudo). `ok` = vendedora dentro dos filtros. */
export function agregar(b: BaseVendas, chave: (v: VendedoraBase) => string | null, ok: (i: number) => boolean): Map<string, Trio> {
  const R = new Map<string, Trio>();
  const pega = (i: number) => {
    if (!ok(i)) return null;
    const k = chave(b.vend[i]);
    if (k == null) return null;
    let r = R.get(k);
    if (!r) R.set(k, (r = trio()));
    return r;
  };
  for (const [i, cat, venda, custo, notas] of b.f) {
    const r = pega(i);
    if (!r) continue;
    for (const K of ['T', cat] as Recorte[]) {
      r[K].v += venda;
      r[K].c += custo;
      r[K].notas += notas;
    }
  }
  for (const [i, cli, sT, sP, sS] of b.c) {
    const r = pega(i);
    if (!r) continue;
    const cod = b.cli[cli][0];
    ([['T', sT], ['P', sP], ['S', sS]] as [Recorte, number][]).forEach(([K, s]) => {
      if (!s) return;
      r[K].a.add(cod);
      if (s === 1) r[K].nw.add(cod);
      if (s === 2) r[K].rc.add(cod);
    });
  }
  for (const r of R.values()) RECORTES.forEach((K) => fechar(r[K]));
  return R;
}
export const total = (b: BaseVendas, ok: (i: number) => boolean): Trio => agregar(b, () => 't', ok).get('t') ?? { T: fechar(novo()), P: fechar(novo()), S: fechar(novo()) };

/** Meta de um conjunto de vendedoras (índices), contra o universo da base. */
export const metaDe = (b: BaseVendas, idx: number[], K: Recorte): ResultadoMeta | null =>
  metaDoRecorte(
    idx.map((i) => b.vend[i].n),
    b.vend,
    b.metas,
    K,
  );

// ---------------------------------------------------------------- carteira
/** Clientes distintos na carteira das vendedoras. null se não há carteira carregada. */
export function carteira(b: BaseVendas, idx: number[]): number | null {
  if (!b.cart.some((x) => x?.length)) return null;
  const s = new Set<number>();
  for (const i of idx) for (const c of b.cart[i] ?? []) s.add(c);
  return s.size;
}
/** Clientes da carteira que a própria vendedora atendeu no mês. */
export function carteiraAtendida(b: BaseVendas, idx: number[]): number {
  const atendidos = new Set(b.c.filter((r) => r[2]).map((r) => `${r[0]}|${r[1]}`));
  const vistos = new Set<number>();
  let n = 0;
  for (const i of idx)
    for (const c of b.cart[i] ?? []) {
      if (vistos.has(c)) continue;
      vistos.add(c);
      if (atendidos.has(`${i}|${c}`)) n++;
    }
  return n;
}

// ---------------------------------------------------------------- venda de ontem
export interface BlocoOntem {
  v: number;
  c: number;
  p: Set<number>;
  mk: number | null;
}
export type TrioOntem = Record<Recorte, BlocoOntem>;
export function agregarOntem(b: BaseVendas, chave: (v: VendedoraBase) => string | null, ok: (i: number) => boolean): Map<string, TrioOntem> {
  const R = new Map<string, TrioOntem>();
  const pega = (i: number) => {
    if (!ok(i)) return null;
    const k = chave(b.vend[i]);
    if (k == null) return null;
    let r = R.get(k);
    if (!r) R.set(k, (r = { T: { v: 0, c: 0, p: new Set(), mk: null }, P: { v: 0, c: 0, p: new Set(), mk: null }, S: { v: 0, c: 0, p: new Set(), mk: null } }));
    return r;
  };
  for (const [i, cat, v, c] of b.of) {
    const r = pega(i);
    if (!r) continue;
    for (const K of ['T', cat] as Recorte[]) {
      r[K].v += v;
      r[K].c += c;
    }
  }
  for (const [i, cli, K] of b.op) pega(i)?.[K].p.add(b.cli[cli][0]);
  for (const r of R.values()) RECORTES.forEach((K) => (r[K].mk = r[K].c > 0 ? r[K].v / r[K].c - 1 : null));
  return R;
}
