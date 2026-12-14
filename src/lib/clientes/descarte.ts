import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BUCKET, codigo } from './tipos';

/**
 * Rotina diária da regra de guarda (migração 0062). Roda com a chave secreta (api/clientes/descarte, agendada na
 * Vercel, ou npm run clientes-descarte). Ordem que não perde nada por engano:
 *   1. o banco diz o que venceu (_cli_descarte_vencido: já tira guardadas e em andamento);
 *   2. apaga os arquivos no Storage e SÓ DEPOIS tira o registro dos que saíram de fato (o banco confere a regra de
 *      novo); se o Storage falhar, nada muda e a próxima rodada tenta de novo;
 *   3. apaga o registro (dados, parecer, histórico) só quando venceu e não sobrou arquivo;
 *   4. limpeza técnica: arquivo sem registro há mais de 2 dias e aviso de e-mail enviado há mais de 90 dias.
 * Ensaio: só conta o que faria, sem apagar nada.
 */

export interface ResultadoDescarte {
  ensaio: boolean;
  /** Solicitações (CAD-xxxx) e quantos arquivos saíram de cada uma. */
  arquivos: { codigo: string; qtd: number }[];
  registros: string[];
  orfaos: number;
  avisos: number;
  erros: string[];
}

type Vencido = { o_que: 'arquivos' | 'registro'; solicitacao_id: string; numero: number; caminhos: string[] };

export async function rodarDescarte(sb: SupabaseClient, ensaio: boolean): Promise<ResultadoDescarte> {
  const r: ResultadoDescarte = { ensaio, arquivos: [], registros: [], orfaos: 0, avisos: 0, erros: [] };
  const { data, error } = await sb.rpc('_cli_descarte_vencido', { p_limite: 300 });
  if (error) return { ...r, erros: [`Lista do que venceu: ${error.message}`] };
  const vencidos = (data ?? []) as Vencido[];

  for (const v of vencidos.filter((x) => x.o_que === 'arquivos')) {
    const cad = codigo(v.numero);
    if (ensaio) {
      r.arquivos.push({ codigo: cad, qtd: v.caminhos.length });
      continue;
    }
    let saiu: string[] = [];
    if (v.caminhos.length) {
      const rem = await sb.storage.from(BUCKET).remove(v.caminhos);
      if (rem.error) {
        r.erros.push(`${cad}: Storage não apagou (${rem.error.message}); tenta de novo amanhã.`);
        continue;
      }
      saiu = (rem.data ?? []).map((o) => o.name);
      // O Storage só devolve o que apagou agora. Arquivo que já não existia (apagado à mão) também conta como saído.
      const faltam = v.caminhos.filter((c) => !saiu.includes(c));
      if (faltam.length) {
        const lista = await sb.storage.from(BUCKET).list(v.solicitacao_id, { limit: 1000 });
        if (lista.error) {
          r.erros.push(`${cad}: não deu para conferir o Storage (${lista.error.message}).`);
        } else {
          const existem = new Set((lista.data ?? []).map((o) => `${v.solicitacao_id}/${o.name}`));
          saiu.push(...faltam.filter((c) => !existem.has(c)));
        }
      }
    }
    const marca = await sb.rpc('_cli_marcar_arquivos_descartados', { p_id: v.solicitacao_id, p_caminhos: saiu });
    if (marca.error) r.erros.push(`${cad}: ${marca.error.message}`);
    else r.arquivos.push({ codigo: cad, qtd: Number(marca.data) || 0 });
  }

  for (const v of vencidos.filter((x) => x.o_que === 'registro')) {
    const cad = codigo(v.numero);
    if (ensaio) {
      r.registros.push(cad);
      continue;
    }
    const d = await sb.rpc('_cli_descartar_registro', { p_id: v.solicitacao_id });
    if (d.error) r.erros.push(`${cad}: ${d.error.message}`);
    else if (d.data === true) r.registros.push(cad);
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
