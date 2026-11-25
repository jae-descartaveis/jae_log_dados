/**
 * Planilha Google de DEVOLUÇÕES (item 66): cópia online do "Dashboard de Entregas JAE", com as mesmas abas do
 * Excel que era importado à mão. Lemos SÓ duas abas:
 *  - BASE DEV-REENT (as devoluções, uma linha por NF/dia);
 *  - MOTIVOS RETORNOS (catálogo de motivos → setor).
 * BASE_DIARIA desta cópia fica de fora de propósito: as operações vêm da planilha diária (corte das 22h), e
 * uma cópia antiga aqui sobrescreveria o que o corte gravou. As abas DASHBOARD* são só fórmulas.
 *
 * As linhas lidas viram um .xlsx em memória com essas duas abas e passam pela MESMA importação do upload
 * (parser, regras, grava só o que mudou, antes/depois). Valores sem formatação: data = número serial, como no
 * arquivo Excel, então o parser trata igual.
 */
import * as XLSX from 'xlsx';
import type { Devolucao } from '@/lib/monitoramento/dados/tipos';
import { ABAS } from '@/lib/monitoramento/importacao/layout-planilha';
import { lerPlanilha } from '@/lib/monitoramento/importacao/parser';
import { chave } from '@/lib/monitoramento/regras/normalizacao';
import { clienteGoogle } from './planilha-diaria';

export function idPlanilhaDevolucoes(): string {
  const v = (process.env.GOOGLE_PLANILHA_DEVOLUCOES_ID ?? '').trim().replace(/^["']|["']$/g, '').trim();
  const m = v.match(/\/d\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : v;
}

type Celula = string | number | boolean | null;

async function pedir<T>(caminho: string): Promise<T> {
  const id = idPlanilhaDevolucoes();
  const c = clienteGoogle(['sheets']);
  if (!id || !c) throw new Error('Planilha de devoluções não configurada (GOOGLE_PLANILHA_DEVOLUCOES_ID e credenciais do robô).');
  try {
    return (await c.request<T>({ url: `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}${caminho}`, timeout: 30000 })).data;
  } catch (e) {
    const st = Number((e as { response?: { status?: number } }).response?.status);
    if (st === 404) throw new Error('Planilha de devoluções não encontrada: confira GOOGLE_PLANILHA_DEVOLUCOES_ID.');
    if (st === 403) throw new Error('Sem acesso à planilha de devoluções: compartilhe com o robô jae-dados-leitor.');
    throw e;
  }
}

const achar = (titulos: string[], apelidos: readonly string[]) => {
  const alvo = apelidos.map(chave);
  return titulos.find((t) => alvo.includes(chave(t))) ?? titulos.find((t) => alvo.some((a) => chave(t).includes(a)));
};

export interface LeituraDevolucoes {
  /** .xlsx em memória só com BASE DEV-REENT e MOTIVOS RETORNOS, pronto para a importação. */
  bytes: Uint8Array;
  abas: { devolucoes: string; motivos?: string };
  linhas: number;
}

export async function lerPlanilhaDevolucoes(): Promise<LeituraDevolucoes> {
  const meta = await pedir<{ sheets: { properties: { title: string } }[] }>('?fields=sheets.properties.title');
  const titulos = meta.sheets.map((s) => s.properties.title);
  const dev = achar(titulos, ABAS.devolucoes);
  if (!dev) throw new Error('A planilha de devoluções não tem a aba BASE DEV-REENT.');
  const mot = achar(titulos, ABAS.motivos);
  const faixas = [dev, mot].filter((x): x is string => !!x);
  const q = faixas.map((t) => `ranges=${encodeURIComponent(`'${t.replace(/'/g, "''")}'`)}`).join('&');
  const r = await pedir<{ valueRanges: { values?: Celula[][] }[] }>(
    `/values:batchGet?${q}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`,
  );
  const wb = XLSX.utils.book_new();
  faixas.forEach((t, i) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(r.valueRanges[i]?.values ?? []), t.slice(0, 31)));
  const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
  return { bytes, abas: { devolucoes: dev, motivos: mot }, linhas: r.valueRanges[0]?.values?.length ?? 0 };
}

// ---------- Ao vivo (item 84) ----------
export interface LeituraDevolucoesDia {
  estado: 'ok' | 'nao_configurado' | 'erro';
  data: string;
  devolucoes: Devolucao[];
  /** Última data com devolução na planilha (para saber se o setor já começou o dia). */
  ultimaData: string | null;
  lidoEm: string;
  mensagem?: string;
}

const CACHE_MS = 45_000;
let cache: { em: number; r: Promise<{ devolucoes: Devolucao[]; lidoEm: string }> } | null = null;

/** Planilha inteira, interpretada pelo MESMO parser da importação. Cache curto (várias telas abertas). */
function lerTodas(forcar: boolean) {
  if (!forcar && cache && Date.now() - cache.em < CACHE_MS) return cache.r;
  const r = (async () => {
    const lido = await lerPlanilhaDevolucoes();
    return { devolucoes: lerPlanilha(lido.bytes).devolucoes, lidoEm: new Date().toISOString() };
  })();
  cache = { em: Date.now(), r };
  r.catch(() => (cache = null));
  return r;
}

/** Devoluções de UM dia lidas agora da planilha online (nada é gravado). */
export async function lerDevolucoesDoDia(data: string, forcar = false): Promise<LeituraDevolucoesDia> {
  if (!idPlanilhaDevolucoes()) return { estado: 'nao_configurado', data, devolucoes: [], ultimaData: null, lidoEm: new Date().toISOString(), mensagem: 'Planilha de devoluções não configurada (GOOGLE_PLANILHA_DEVOLUCOES_ID).' };
  try {
    const { devolucoes, lidoEm } = await lerTodas(forcar);
    const ultimaData = devolucoes.reduce<string | null>((m, d) => (!m || d.data > m ? d.data : m), null);
    return { estado: 'ok', data, devolucoes: devolucoes.filter((d) => d.data === data), ultimaData, lidoEm };
  } catch (e) {
    return { estado: 'erro', data, devolucoes: [], ultimaData: null, lidoEm: new Date().toISOString(), mensagem: (e as Error).message };
  }
}
