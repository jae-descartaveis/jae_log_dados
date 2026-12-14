import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BUCKET, codigo } from './tipos';

/**
 * Rotina diária da regra de guarda (migração 0062). Roda com a chave secreta (api/clientes/descarte, agendada na
 * Vercel, ou npm run clientes-descarte). Ordem que não perde nada por engano:
 *   1. o banco diz o que fazer (_cli_descarte_vencido): solicitação substituída por uma mais nova do mesmo CNPJ/CPF
 *      (apagar inteira) e solicitação com 180 dias de concluída (compilar em resumo);
 *   2. apaga os arquivos no Storage e SÓ DEPOIS tira o registro dos que saíram de fato (o banco confere a regra de
 *      novo); se o Storage falhar, nada muda e a próxima rodada tenta de novo;
 *   3. limpeza técnica: arquivo sem registro há mais de 2 dias; aviso de e-mail e do sino com mais de 180 dias.
 * Ensaio: só conta o que faria, sem apagar nada.
 */

export interface ResultadoDescarte {
  ensaio: boolean;
  /** Solicitações (CAD-xxxx) compiladas e quantos documentos saíram de cada uma. */
  compiladas: { codigo: string; qtd: number }[];
  /** Apagadas por terem sido substituídas por uma mais nova. */
  substituidas: string[];
  orfaos: number;
  avisos: number;
  erros: string[];
}

type Vencido = { o_que: 'compilar' | 'substituida'; solicitacao_id: string; numero: number; caminhos: string[] };

/** Apaga no Storage e devolve os caminhos que não existem mais (apagados agora ou antes, à mão). null = falhou. */
async function apagarNoStorage(sb: SupabaseClient, v: Vencido, erros: string[]): Promise<string[] | null> {
  if (!v.caminhos.length) return [];
  const cad = codigo(v.numero);
  const rem = await sb.storage.from(BUCKET).remove(v.caminhos);
  if (rem.error) {
    erros.push(`${cad}: Storage não apagou (${rem.error.message}); tenta de novo amanhã.`);
    return null;
  }
  const saiu = (rem.data ?? []).map((o) => o.name);
  const faltam = v.caminhos.filter((c) => !saiu.includes(c));
  if (faltam.length) {
    const lista = await sb.storage.from(BUCKET).list(v.solicitacao_id, { limit: 1000 });
    if (lista.error) erros.push(`${cad}: não deu para conferir o Storage (${lista.error.message}).`);
    else {
      const existem = new Set((lista.data ?? []).map((o) => `${v.solicitacao_id}/${o.name}`));
      saiu.push(...faltam.filter((c) => !existem.has(c)));
    }
  }
  return saiu;
}

export async function rodarDescarte(sb: SupabaseClient, ensaio: boolean): Promise<ResultadoDescarte> {
  const r: ResultadoDescarte = { ensaio, compiladas: [], substituidas: [], orfaos: 0, avisos: 0, erros: [] };
  const { data, error } = await sb.rpc('_cli_descarte_vencido', { p_limite: 300 });
  if (error) return { ...r, erros: [`Lista do que fazer: ${error.message}`] };

  for (const v of (data ?? []) as Vencido[]) {
    const cad = codigo(v.numero);
    if (ensaio) {
      if (v.o_que === 'compilar') r.compiladas.push({ codigo: cad, qtd: v.caminhos.length });
      else r.substituidas.push(cad);
      continue;
    }
    const saiu = await apagarNoStorage(sb, v, r.erros);
    if (saiu === null) continue;
    if (v.o_que === 'compilar') {
      const c = await sb.rpc('_cli_compilar', { p_id: v.solicitacao_id, p_caminhos: saiu });
      if (c.error) r.erros.push(`${cad}: ${c.error.message}`);
      else r.compiladas.push({ codigo: cad, qtd: Number(c.data) || 0 });
    } else {
      const c = await sb.rpc('_cli_apagar_substituida', { p_id: v.solicitacao_id, p_caminhos: saiu });
      if (c.error) r.erros.push(`${cad}: ${c.error.message}`);
      else if (c.data === true) r.substituidas.push(cad);
    }
  }

  const orf = await sb.rpc('_cli_orfaos', { p_limite: 500 });
  if (orf.error) r.erros.push(`Arquivos sem registro: ${orf.error.message}`);
  else {
    const caminhos = ((orf.data ?? []) as { caminho: string }[]).map((o) => o.caminho);
    if (ensaio) r.orfaos = caminhos.length;
    else
      for (let i = 0; i < caminhos.length; i += 100) {
        const rem = await sb.storage.from(BUCKET).remove(caminhos.slice(i, i + 100));
        if (rem.error) {
          r.erros.push(`Arquivos sem registro: ${rem.error.message}`);
          break;
        }
        r.orfaos += (rem.data ?? []).length;
      }
    if (!ensaio && r.orfaos) await sb.rpc('_cli_anotar_orfaos', { p_qtd: r.orfaos });
  }

  if (!ensaio) {
    const av = await sb.rpc('_cli_limpar_avisos');
    if (av.error) r.erros.push(`Avisos: ${av.error.message}`);
    else r.avisos = Number(av.data) || 0;
  }
  return r;
}
