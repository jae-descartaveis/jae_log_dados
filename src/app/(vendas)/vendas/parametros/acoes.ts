'use server';

import { revalidatePath } from 'next/cache';
import { supabaseAdmin, usuarioVendas } from '@/lib/supabase/servidor';
import { gravarMarkup, marcarDia, trocarChamex, trocarEquipes, trocarMetas, type LinhaEquipe } from '@/lib/vendas/parametros';
import type { ValorMeta } from '@/lib/vendas/regras';

/**
 * Parâmetros do Vendas (11/12/2026). Administrador do Vendas: equipes, Chamex, metas e dias úteis; operador: só metas.
 * Grava com a chave secreta depois de conferir o papel (as políticas do banco dizem o mesmo).
 */
export type Resposta = { ok: true; msg: string } | { ok: false; erro: string };

async function papel() {
  const u = await usuarioVendas();
  if (!u) return null;
  return u.papel === 'admin' || u.administrador ? 'admin' : u.papel;
}
const falha = (e: unknown): Resposta => ({ ok: false, erro: e instanceof Error ? e.message : String(e) });
const pronto = (msg: string): Resposta => {
  revalidatePath('/vendas', 'layout');
  return { ok: true, msg };
};
const mesOk = (m: unknown): m is string => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const valor = (x: unknown): ValorMeta => {
  const o = (x ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => Math.max(0, Math.round((Number(v) || 0) * 100) / 100);
  return { S: n(o.S), P: n(o.P) };
};
const mapa = (x: unknown) =>
  Object.fromEntries(
    Object.entries((x ?? {}) as Record<string, unknown>)
      .filter(([k]) => k.trim() && k.length <= 120)
      .map(([k, v]) => [k.trim(), valor(v)]),
  );

export async function salvarMetas(mes: string, metas: unknown, markup: unknown): Promise<Resposta> {
  const p = await papel();
  if (p !== 'admin' && p !== 'operador') return { ok: false, erro: 'Só o operador ou o administrador do Vendas altera metas.' };
  if (!mesOk(mes)) return { ok: false, erro: 'Mês inválido.' };
  try {
    const m = (metas ?? {}) as Record<string, unknown>;
    const sb = supabaseAdmin();
    const n = await trocarMetas(sb, mes, { gerencia: mapa(m.gerencia), supervisao: mapa(m.supervisao), vendedora: mapa(m.vendedora) });
    const mk = (markup ?? {}) as Record<string, unknown>;
    const fr = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) < 10 ? Number(v) : NaN);
    await gravarMarkup(sb, mes, { S: fr(mk.S), P: fr(mk.P) });
    return pronto(`${n} metas de ${mes.slice(5)}/${mes.slice(0, 4)} gravadas.`);
  } catch (e) {
    return falha(e);
  }
}

export async function salvarEquipes(linhas: unknown): Promise<Resposta> {
  if ((await papel()) !== 'admin') return { ok: false, erro: 'Só o administrador do Vendas altera as equipes.' };
  try {
    const l = (Array.isArray(linhas) ? linhas : []).slice(0, 2000).map(
      (x): LinhaEquipe => ({
        vendedora: String(x?.vendedora ?? '').slice(0, 120),
        supervisao: String(x?.supervisao ?? '').slice(0, 120),
        gerencia: String(x?.gerencia ?? '').slice(0, 120),
        acompanha: x?.acompanha ? String(x.acompanha).slice(0, 120) : null,
      }),
    );
    const nomes = l.map((x) => x.vendedora.trim()).filter(Boolean);
    const rep = nomes.find((n, i) => nomes.indexOf(n) !== i);
    if (rep) return { ok: false, erro: `Vendedora repetida na lista: ${rep}.` };
    const n = await trocarEquipes(supabaseAdmin(), l);
    return pronto(`${n} vendedoras gravadas nas equipes.`);
  } catch (e) {
    return falha(e);
  }
}

export async function salvarChamex(codigos: unknown): Promise<Resposta> {
  if ((await papel()) !== 'admin') return { ok: false, erro: 'Só o administrador do Vendas altera os códigos Chamex.' };
  try {
    const l = (Array.isArray(codigos) ? codigos : []).map((c) => String(c).slice(0, 40));
    const n = await trocarChamex(supabaseAdmin(), l);
    return pronto(`${n} códigos Chamex gravados. Vale para o faturado que o robô gravar daqui em diante; para refazer o mês, rode a coleta do mês de novo.`);
  } catch (e) {
    return falha(e);
  }
}

export async function marcarDiaUtil(data: string, util: boolean): Promise<Resposta> {
  if ((await papel()) !== 'admin') return { ok: false, erro: 'Só o administrador do Vendas altera os dias úteis.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data))) return { ok: false, erro: 'Data inválida.' };
  try {
    await marcarDia(supabaseAdmin(), data, !!util);
    return pronto(`${data.split('-').reverse().join('/')} ${util ? 'conta' : 'não conta'} como dia útil.`);
  } catch (e) {
    return falha(e);
  }
}
