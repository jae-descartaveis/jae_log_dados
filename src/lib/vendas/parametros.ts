import type { SupabaseClient } from '@supabase/supabase-js';
import type { Cat, ValorMeta } from './regras';

/**
 * Vendas (11/12/2026): gravação das tabelas de referência (equipes, Chamex, metas, markup, dias úteis).
 * Mesma porta para a tela Parâmetros e para o terminal (npm run vendas-parametros), que carrega um arquivo JSON local
 * (dados-locais/vendas/, fora do Git). Equipes e Chamex: o arquivo troca a lista inteira; metas: troca as do mês.
 */

export interface LinhaEquipe {
  vendedora: string;
  supervisao: string;
  gerencia: string;
  acompanha?: string | null;
}

export interface ArquivoParametros {
  /** Mês das metas ('AAAA-MM'). */
  mes: string;
  equipes?: LinhaEquipe[];
  chamex?: string[];
  metas?: { gerencia: Record<string, ValorMeta>; supervisao: Record<string, ValorMeta>; vendedora: Record<string, ValorMeta> };
  markup?: Partial<Record<Cat, number>>;
  /** Dias de semana que a empresa não conta como úteis no mês (o resto segue o robô: seg a sex menos feriados). */
  diasNaoUteis?: string[];
}

const limpo = (s: string) => s.trim();

export async function trocarEquipes(sb: SupabaseClient, linhas: LinhaEquipe[]) {
  const l = linhas
    .filter((x) => x.vendedora?.trim() && x.supervisao?.trim() && x.gerencia?.trim())
    .map((x) => ({ vendedora: limpo(x.vendedora), supervisao: limpo(x.supervisao), gerencia: limpo(x.gerencia), acompanha_gerencia: x.acompanha?.trim() || null, atualizado_em: new Date().toISOString() }));
  if (!l.length) throw new Error('Nenhuma vendedora na lista de equipes.');
  const { error } = await sb.from('vd_equipes').delete().neq('vendedora', '');
  if (error) throw new Error(`vd_equipes: ${error.message}`);
  const { error: e2 } = await sb.from('vd_equipes').insert(l);
  if (e2) throw new Error(`vd_equipes: ${e2.message}`);
  return l.length;
}

export async function trocarChamex(sb: SupabaseClient, codigos: string[]) {
  const l = [...new Set(codigos.map(limpo).filter(Boolean))].map((codigo) => ({ codigo }));
  const { error } = await sb.from('vd_chamex').delete().neq('codigo', '');
  if (error) throw new Error(`vd_chamex: ${error.message}`);
  if (l.length) {
    const { error: e2 } = await sb.from('vd_chamex').insert(l);
    if (e2) throw new Error(`vd_chamex: ${e2.message}`);
  }
  return l.length;
}

export async function trocarMetas(sb: SupabaseClient, mes: string, metas: NonNullable<ArquivoParametros['metas']>) {
  if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error('Mês inválido (use AAAA-MM).');
  const linhas = (['gerencia', 'supervisao', 'vendedora'] as const).flatMap((nivel) =>
    Object.entries(metas[nivel] ?? {}).map(([chave, v]) => ({ mes, nivel, chave: limpo(chave), meta_padrao: Number(v.S) || 0, meta_papel: Number(v.P) || 0, atualizado_em: new Date().toISOString() })),
  );
  const { error } = await sb.from('vd_metas').delete().eq('mes', mes);
  if (error) throw new Error(`vd_metas: ${error.message}`);
  if (linhas.length) {
    const { error: e2 } = await sb.from('vd_metas').insert(linhas);
    if (e2) throw new Error(`vd_metas: ${e2.message}`);
  }
  return linhas.length;
}

export async function gravarMarkup(sb: SupabaseClient, mes: string, markup: Partial<Record<Cat, number>>) {
  const l = (Object.entries(markup) as [Cat, number][]).filter(([, v]) => Number.isFinite(v)).map(([categoria, v]) => ({ mes, categoria, markup: v }));
  if (!l.length) return 0;
  const { error } = await sb.from('vd_metas_markup').upsert(l, { onConflict: 'mes,categoria' });
  if (error) throw new Error(`vd_metas_markup: ${error.message}`);
  return l.length;
}

/** Marca um dia como útil ou não (vale sobre o que o robô calculou). */
export async function marcarDia(sb: SupabaseClient, data: string, util: boolean) {
  const { error } = await sb.from('vd_calendario').upsert({ data, util, definido_por: 'usuario' }, { onConflict: 'data' });
  if (error) throw new Error(`vd_calendario: ${error.message}`);
}

export async function gravarArquivo(sb: SupabaseClient, a: ArquivoParametros) {
  const r: string[] = [];
  if (a.equipes) r.push(`${await trocarEquipes(sb, a.equipes)} vendedoras nas equipes`);
  if (a.chamex) r.push(`${await trocarChamex(sb, a.chamex)} códigos Chamex`);
  if (a.metas) r.push(`${await trocarMetas(sb, a.mes, a.metas)} metas de ${a.mes}`);
  if (a.markup) r.push(`${await gravarMarkup(sb, a.mes, a.markup)} metas de markup`);
  for (const d of a.diasNaoUteis ?? []) await marcarDia(sb, d, false);
  if (a.diasNaoUteis?.length) r.push(`${a.diasNaoUteis.length} dia(s) marcados como não úteis`);
  return r;
}
