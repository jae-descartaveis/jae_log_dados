import type { SupabaseClient } from '@supabase/supabase-js';
import { atualizarEquipePeloWms } from './equipe';

/**
 * Integração com o WMS Nexus (API REST do TOTVS Protheus), SÓ LEITURA. Regras combinadas em 26/11/2026:
 *  - a conferência do WMS é POR NF (uma linha por nota fiscal), e cada produto traz o horário em que foi lançado;
 *  - os conferentes lançam conforme contam: INÍCIO da contagem = primeiro produto lançado;
 *    FIM = último produto lançado, quando todos foram lançados ou a conferência foi salva (até como parcial);
 *  - a NF do WMS tem zeros à esquerda ("000217414"); a nossa, não ("217414");
 *  - no carro (recebimento), a contagem vai do primeiro início ao último fim das suas NFs; o fim só aparece
 *    quando todas as NFs que começaram já terminaram;
 *  - os campos de contagem vêm só do WMS (travados para digitação).
 * Sem import de Next: usado pela rota /api/agendamento/wms e pelo robô do GitHub (scripts/agendamento).
 */

const API = 'https://nexustecnologia222840.protheus.cloudtotvs.com.br:10857/rest31';
const EMPRESA = '31';
const FILIAL = '0101';
/** Intervalo mínimo entre duas consultas do mesmo dia (várias telas abertas = uma consulta por minuto). */
export const INTERVALO_MIN_MS = 55_000;

interface ProdutoWms {
  horaConf?: string;
  userConf?: string;
  userFinaliz?: string;
}
interface NfWms {
  NotaFiscal: string;
  Serie: string;
  NomeCliente?: string;
  produtos?: ProdutoWms[];
}

export interface ContagemNF {
  nf: string;
  serie: string;
  inicio: string;
  fim: string;
  produtos: number;
  lancados: number;
  /** Usuários do WMS que lançaram produtos desta NF (conferentes). */
  usuarios: string[];
  /** Nome do fornecedor no WMS. */
  fornecedor: string;
}

/** Número da NF só com dígitos e sem zeros à esquerda, para comparar WMS × agendamento. */
export const normalizarNF = (s: string | null | undefined) => String(s ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');

/** Primeira palavra significativa do fornecedor ("GOEDERT LTDA" → "goedert"), para casar WMS × agendamento. */
const chaveFornecedor = (s: string) =>
  (s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .find((p) => p.length >= 3) ?? '');

interface NotaParaCasar {
  id: number;
  nf_numero: string | null;
  fornecedor: string;
}

/**
 * Casa as notas do dia com as NFs do WMS (revisão de 26/11/2026: NFs sem número ou digitadas errado ficavam
 * sem contagem). Em ordem, sem usar a mesma NF do WMS duas vezes:
 *  1) mesmo número de NF;
 *  2) mesmo fornecedor e um número termina com o outro (ex.: digitado 172334, no WMS 1172334);
 *  3) mesmo fornecedor e sobrou exatamente uma nota sem par de cada lado (ex.: NF não preenchida).
 * Devolve id da nota → NF do WMS.
 */
export function casarNotas(notas: NotaParaCasar[], contagens: ContagemNF[]): Map<number, ContagemNF> {
  const par = new Map<number, ContagemNF>();
  const usadas = new Set<string>();
  const porNF = new Map(contagens.filter((c) => c.nf).map((c) => [c.nf, c]));
  for (const n of notas) {
    const c = porNF.get(normalizarNF(n.nf_numero));
    if (c && !usadas.has(c.nf)) {
      par.set(n.id, c);
      usadas.add(c.nf);
    }
  }
  const sobra = () => ({ ns: notas.filter((n) => !par.has(n.id)), cs: contagens.filter((c) => c.nf && !usadas.has(c.nf)) });
  const casar = (n: NotaParaCasar, c: ContagemNF) => {
    par.set(n.id, c);
    usadas.add(c.nf);
  };
  // 2) sufixo, dentro do mesmo fornecedor, só quando há um único candidato
  for (const n of sobra().ns) {
    const nf = normalizarNF(n.nf_numero);
    if (nf.length < 4) continue;
    const k = chaveFornecedor(n.fornecedor);
    const cand = sobra().cs.filter((c) => chaveFornecedor(c.fornecedor) === k && (c.nf.endsWith(nf) || nf.endsWith(c.nf)));
    if (cand.length === 1) casar(n, cand[0]);
  }
  // 3) uma nota e uma NF sobrando do mesmo fornecedor
  const { ns, cs } = sobra();
  for (const k of new Set(ns.map((n) => chaveFornecedor(n.fornecedor)).filter(Boolean))) {
    const nk = ns.filter((n) => chaveFornecedor(n.fornecedor) === k);
    const ck = cs.filter((c) => chaveFornecedor(c.fornecedor) === k);
    if (nk.length === 1 && ck.length === 1) casar(nk[0], ck[0]);
  }
  return par;
}

/** Início e fim da contagem de cada NF, pela regra acima. */
export function contagensDoWms(lista: NfWms[]): ContagemNF[] {
  return lista.map((n) => {
    const p = n.produtos ?? [];
    const horas = p.map((x) => (x.horaConf ?? '').trim().slice(0, 5)).filter((h) => /^\d{2}:\d{2}$/.test(h)).sort();
    const salva = p.some((x) => (x.userFinaliz ?? '').trim());
    const todos = p.length > 0 && horas.length === p.length;
    return {
      nf: normalizarNF(n.NotaFiscal),
      serie: n.Serie,
      inicio: horas[0] ?? '',
      fim: horas.length && (todos || salva) ? horas[horas.length - 1] : '',
      produtos: p.length,
      lancados: horas.length,
      usuarios: [...new Set(p.map((x) => (x.userConf ?? '').trim()).filter(Boolean))],
      fornecedor: (n.NomeCliente ?? '').trim(),
    };
  });
}

/** Token do WMS (vale 1 hora), reaproveitado entre execuções pela tabela ag_wms_token. */
async function token(sb: SupabaseClient, renovar = false): Promise<string> {
  if (!renovar) {
    const { data } = await sb.from('ag_wms_token').select('token, expira_em').eq('id', 1).maybeSingle();
    if (data && new Date(data.expira_em).getTime() - Date.now() > 120_000) return data.token as string;
  }
  const usuario = process.env.WMS_USUARIO;
  const senha = process.env.WMS_SENHA;
  if (!usuario || !senha) throw new Error('WMS_USUARIO / WMS_SENHA não configurados.');
  const r = await fetch(`${API}/api/oauth2/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: usuario, password: senha }),
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!r.ok || !j.access_token) throw new Error(`Login no WMS recusado (${r.status}).`);
  await sb.from('ag_wms_token').upsert({ id: 1, token: j.access_token, expira_em: new Date(Date.now() + (j.expires_in ?? 3600) * 1000).toISOString() });
  return j.access_token;
}

/** Conferências de NF de entrada de um dia (AAAA-MM-DD). */
export async function consultarWms(sb: SupabaseClient, dia: string): Promise<NfWms[]> {
  const d = dia.replace(/-/g, '');
  const url = `${API}/conferencia_nf_entrada/status?empresa=${EMPRESA}&filial=${FILIAL}&dataIni=${d}&dataFim=${d}`;
  for (const renovar of [false, true]) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${await token(sb, renovar)}` }, cache: 'no-store' });
    if (r.status === 401 && !renovar) continue;
    if (!r.ok) throw new Error(`WMS respondeu ${r.status}.`);
    const j = await r.json().catch(() => []);
    return Array.isArray(j) ? (j as NfWms[]) : [];
  }
  return [];
}

export interface ResultadoSincronizacao {
  dia: string;
  executadoEm: string;
  /** true = não consultou agora (houve consulta há menos de um minuto); os números são da última. */
  pulado: boolean;
  ok: boolean;
  nfsWms: number;
  nfsCasadas: number;
  /** Notas e recebimentos alterados nesta execução (0 = nada mudou). */
  atualizadas: number;
  erro: string | null;
}

interface NotaBanco {
  id: number;
  agendamento_id: number;
  nf_numero: string | null;
  hora_inicio_contagem: string;
  hora_fim_contagem: string;
}

/**
 * Consulta o WMS e grava início/fim da contagem nas notas do dia e no recebimento de cada carro.
 * `sb` precisa da chave secreta (grava nas tabelas ag_* sem passar pelo papel do usuário).
 */
export async function sincronizarWms(sb: SupabaseClient, dia: string, opcoes: { forcar?: boolean } = {}): Promise<ResultadoSincronizacao> {
  const { data: ultima } = await sb.from('ag_wms_sincronizacao').select('*').eq('dia', dia).maybeSingle();
  if (!opcoes.forcar && ultima && Date.now() - new Date(ultima.executado_em).getTime() < INTERVALO_MIN_MS) {
    return { dia, executadoEm: ultima.executado_em, pulado: true, ok: ultima.ok, nfsWms: ultima.nfs_wms, nfsCasadas: ultima.nfs_casadas, atualizadas: 0, erro: ultima.erro };
  }
  const agora = new Date().toISOString();
  // Marca antes de consultar: outra tela que chegar junto já pula.
  await sb.from('ag_wms_sincronizacao').upsert({ dia, executado_em: agora, ok: ultima?.ok ?? true, nfs_wms: ultima?.nfs_wms ?? 0, nfs_casadas: ultima?.nfs_casadas ?? 0, erro: ultima?.erro ?? null });

  try {
    const contagens = contagensDoWms(await consultarWms(sb, dia));
    const porNF = new Map(contagens.filter((c) => c.nf).map((c) => [c.nf, c]));

    const { data: ags, error: e1 } = await sb.from('ag_agendamentos').select('id, data_agenda, tipo_carga, local, estado, fornecedor').eq('data_agenda', dia).neq('estado', 'cancelado');
    if (e1) throw new Error(e1.message);
    const ids = (ags ?? []).map((a) => Number(a.id));
    const [{ data: notas, error: e2 }, { data: recs, error: e3 }] = ids.length
      ? await Promise.all([
          sb.from('ag_notas').select('id, agendamento_id, nf_numero, hora_inicio_contagem, hora_fim_contagem').in('agendamento_id', ids),
          sb.from('ag_recebimentos').select('agendamento_id, hora_inicio_contagem, hora_fim_contagem').in('agendamento_id', ids),
        ])
      : [{ data: [], error: null }, { data: [], error: null }];
    if (e2) throw new Error(e2.message);
    if (e3) throw new Error(e3.message);

    let atualizadas = 0;
    const casadas = new Set<string>();
    const notasPor = new Map<number, NotaBanco[]>();
    const fornecedorAg = new Map((ags ?? []).map((a) => [Number(a.id), a.fornecedor as string]));
    const pares = casarNotas(
      ((notas ?? []) as NotaBanco[]).map((n) => ({ id: n.id, nf_numero: n.nf_numero, fornecedor: fornecedorAg.get(n.agendamento_id) ?? '' })),
      contagens,
    );
    // NF do WMS → agendamento do dia (para a equipe saber em qual recebimento cada conferente está).
    const agDaNF = new Map<string, number>();
    for (const n of (notas ?? []) as NotaBanco[]) {
      const c = pares.get(n.id);
      if (c) {
        casadas.add(c.nf);
        agDaNF.set(c.nf, n.agendamento_id);
        // NF não preenchida no agendamento: grava o número que está no WMS.
        const nfVazia = !normalizarNF(n.nf_numero);
        if (nfVazia || c.inicio !== n.hora_inicio_contagem || c.fim !== n.hora_fim_contagem) {
          const { error } = await sb
            .from('ag_notas')
            .update({ hora_inicio_contagem: c.inicio, hora_fim_contagem: c.fim, wms_em: agora, ...(nfVazia ? { nf_numero: c.nf } : {}) })
            .eq('id', n.id);
          if (error) throw new Error(error.message);
          n.hora_inicio_contagem = c.inicio;
          n.hora_fim_contagem = c.fim;
          atualizadas++;
        }
      }
      notasPor.set(n.agendamento_id, [...(notasPor.get(n.agendamento_id) ?? []), n]);
    }
    const contagemTerminada = new Map<number, boolean>();

    // Carro: primeiro início e último fim das NFs (fim só quando todas as que começaram terminaram).
    const recPor = new Map((recs ?? []).map((r) => [Number(r.agendamento_id), r]));
    for (const a of ags ?? []) {
      const ns = (notasPor.get(Number(a.id)) ?? []).filter((n) => n.hora_inicio_contagem);
      if (!ns.length) continue;
      const inicio = ns.map((n) => n.hora_inicio_contagem).sort()[0];
      const fim = ns.every((n) => n.hora_fim_contagem) ? ns.map((n) => n.hora_fim_contagem).sort().at(-1)! : '';
      contagemTerminada.set(Number(a.id), Boolean(fim));
      const r = recPor.get(Number(a.id));
      if (r && r.hora_inicio_contagem === inicio && r.hora_fim_contagem === fim) continue;
      const { error } = r
        ? await sb.from('ag_recebimentos').update({ hora_inicio_contagem: inicio, hora_fim_contagem: fim }).eq('agendamento_id', a.id)
        : await sb.from('ag_recebimentos').insert({ agendamento_id: a.id, data: a.data_agenda, tipo_carga: a.tipo_carga, local: a.local, hora_inicio_contagem: inicio, hora_fim_contagem: fim });
      if (error) throw new Error(error.message);
      atualizadas++;
    }

    // Equipe (26/11/2026): só no dia de hoje, quem está numa conferência iniciada passa a "conferindo".
    if (dia === new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })) {
      atualizadas += await atualizarEquipePeloWms(
        sb,
        dia,
        contagens.filter((c) => c.nf && c.inicio).map((c) => {
          const ag = agDaNF.get(c.nf) ?? null;
          return { nf: c.nf, fornecedor: (ag && fornecedorAg.get(ag)) || c.fornecedor, agendamentoId: ag, usuarios: c.usuarios, terminou: Boolean(c.fim) };
        }),
        contagemTerminada,
      );
    }

    const res = { dia, executado_em: agora, ok: true, nfs_wms: porNF.size, nfs_casadas: casadas.size, erro: null };
    await sb.from('ag_wms_sincronizacao').upsert(res);
    return { dia, executadoEm: agora, pulado: false, ok: true, nfsWms: porNF.size, nfsCasadas: casadas.size, atualizadas, erro: null };
  } catch (e) {
    const erro = e instanceof Error ? e.message : 'Erro ao consultar o WMS.';
    await sb.from('ag_wms_sincronizacao').upsert({ dia, executado_em: agora, ok: false, nfs_wms: ultima?.nfs_wms ?? 0, nfs_casadas: ultima?.nfs_casadas ?? 0, erro });
    return { dia, executadoEm: agora, pulado: false, ok: false, nfsWms: ultima?.nfs_wms ?? 0, nfsCasadas: ultima?.nfs_casadas ?? 0, atualizadas: 0, erro };
  }
}
