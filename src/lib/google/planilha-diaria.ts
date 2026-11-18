/**
 * Botão Ao vivo (item 57): lê a aba do dia (DD-MM-AAAA) da planilha diária.
 * Só leitura, nada é gravado no banco. Passa pelo MESMO parser da importação,
 * então as regras de normalização, rodapé de totais etc. são as mesmas.
 *
 * Origem:
 *  - Google Sheets (conta de serviço): GOOGLE_PLANILHA_DIARIA_ID + credenciais
 *    (arquivo GOOGLE_CREDENCIAIS_ARQUIVO localmente; GOOGLE_SERVICE_ACCOUNT_EMAIL/
 *    GOOGLE_PRIVATE_KEY na Vercel).
 *  - Arquivo local de teste: AO_VIVO_ARQUIVO_TESTE=caminho.xlsx (tem prioridade;
 *    serve para testar o painel enquanto o acesso ao Google não é liberado).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { JWT } from 'google-auth-library';
import * as XLSX from 'xlsx';
import type { Aviso, Entrega } from '@/lib/dados/tipos';
import { lerPlanilha } from '@/lib/importacao/parser';

export type EstadoAoVivo = 'ok' | 'sem_aba' | 'sem_acesso' | 'nao_configurado' | 'erro';

export interface LeituraAoVivo {
  estado: EstadoAoVivo;
  origem: 'google' | 'arquivo_teste' | null;
  /** Dia pedido (AAAA-MM-DD). */
  data: string;
  aba: string;
  /** Dias com aba na planilha (AAAA-MM-DD), do mais recente para o mais antigo. */
  diasDisponiveis: string[];
  entregas: Entrega[];
  avisos: Aviso[];
  lidoEm: string;
  mensagem?: string;
}

type Celula = string | number | boolean | null;

const RE_ABA = /^(\d{2})-(\d{2})-(\d{4})$/;
export const abaDoDia = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
const isoDaAba = (aba: string) => {
  const m = aba.trim().match(RE_ABA);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
const diasDe = (abas: string[]) =>
  abas.map(isoDaAba).filter((d): d is string => !!d).sort().reverse();

/** Hoje no fuso de São Paulo (o servidor pode estar em UTC). */
export function hojeSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** Monta uma pasta com só a aba do dia e passa pelo parser da importação. */
function interpretar(aba: string, linhas: Celula[][]) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), aba);
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const r = lerPlanilha(buf, { statusVazio: '', rotaOriginal: true });
  return { entregas: r.entregas, avisos: r.avisos };
}

// ---------- Credenciais Google ----------
function clienteGoogle(): JWT | null {
  let email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  let chave = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!email || !chave || chave.includes('...')) {
    const arq = resolve(process.env.GOOGLE_CREDENCIAIS_ARQUIVO || 'credenciais-google.json');
    if (!existsSync(arq)) return null;
    const j = JSON.parse(readFileSync(arq, 'utf8'));
    email = j.client_email;
    chave = j.private_key;
  }
  if (!email || !chave) return null;
  return new JWT({ email, key: chave, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
}

const statusDe = (e: unknown) => {
  const err = e as { response?: { status?: number }; code?: number | string };
  return Number(err.response?.status ?? err.code);
};

async function lerDoGoogle(data: string, id: string, cliente: JWT): Promise<LeituraAoVivo> {
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}`;
  const aba = abaDoDia(data);
  const lidoEm = new Date().toISOString();
  const vazio = { origem: 'google' as const, data, aba, entregas: [], avisos: [], lidoEm };
  let diasDisponiveis: string[] = [];
  try {
    const meta = await cliente.request<{ sheets?: { properties?: { title?: string } }[] }>({
      url: `${base}?fields=sheets.properties.title`,
      timeout: 20000,
    });
    const abas = (meta.data.sheets ?? []).map((s) => s.properties?.title ?? '');
    diasDisponiveis = diasDe(abas);
    const nomeReal = abas.find((t) => t.trim() === aba);
    if (!nomeReal) return { ...vazio, estado: 'sem_aba', diasDisponiveis, mensagem: `A planilha ainda não tem a aba ${aba}.` };

    const valores = await cliente.request<{ values?: Celula[][] }>({
      url: `${base}/values/${encodeURIComponent(`'${nomeReal.replace(/'/g, "''")}'`)}?valueRenderOption=UNFORMATTED_VALUE`,
      timeout: 20000,
    });
    return { ...vazio, estado: 'ok', diasDisponiveis, ...interpretar(aba, valores.data.values ?? []) };
  } catch (e) {
    const st = statusDe(e);
    if (st === 403 || st === 404) {
      return { ...vazio, estado: 'sem_acesso', diasDisponiveis, mensagem: 'A planilha ainda não está compartilhada com o robô (conta de serviço).' };
    }
    return { ...vazio, estado: 'erro', diasDisponiveis, mensagem: `Falha ao ler a planilha Google${st ? ` (código ${st})` : ''}.` };
  }
}

function lerDoArquivo(data: string, caminho: string): LeituraAoVivo {
  const aba = abaDoDia(data);
  const lidoEm = new Date().toISOString();
  const vazio = { origem: 'arquivo_teste' as const, data, aba, entregas: [], avisos: [], lidoEm };
  const arq = resolve(caminho);
  if (!existsSync(arq)) return { ...vazio, estado: 'nao_configurado', diasDisponiveis: [], mensagem: 'Arquivo de teste não encontrado.' };
  // Lê só os nomes das abas e depois só a aba do dia (o arquivo tem dezenas de abas).
  const nomes = XLSX.read(readFileSync(arq), { type: 'buffer', bookSheets: true }).SheetNames;
  const diasDisponiveis = diasDe(nomes);
  const nomeReal = nomes.find((t) => t.trim() === aba);
  if (!nomeReal) return { ...vazio, estado: 'sem_aba', diasDisponiveis, mensagem: `O arquivo de teste não tem a aba ${aba}.` };
  const wb = XLSX.read(readFileSync(arq), { type: 'buffer', sheets: [nomeReal] });
  const linhas = XLSX.utils.sheet_to_json<Celula[]>(wb.Sheets[nomeReal], { header: 1, raw: true, defval: '' });
  return { ...vazio, estado: 'ok', diasDisponiveis, ...interpretar(aba, linhas) };
}

// Cache curto: várias pessoas com o painel aberto não multiplicam as leituras no Google.
const CACHE_MS = 45_000;
const cache = new Map<string, { em: number; r: Promise<LeituraAoVivo> }>();

export function lerDiaAoVivo(data: string, forcar = false): Promise<LeituraAoVivo> {
  const c = cache.get(data);
  if (!forcar && c && Date.now() - c.em < CACHE_MS) return c.r;
  const r = lerSemCache(data);
  cache.set(data, { em: Date.now(), r });
  r.catch(() => cache.delete(data));
  return r;
}

async function lerSemCache(data: string): Promise<LeituraAoVivo> {
  const teste = process.env.AO_VIVO_ARQUIVO_TESTE;
  if (teste) return lerDoArquivo(data, teste);
  const id = process.env.GOOGLE_PLANILHA_DIARIA_ID;
  const cliente = clienteGoogle();
  if (!id || !cliente) {
    return {
      estado: 'nao_configurado', origem: null, data, aba: abaDoDia(data), diasDisponiveis: [], entregas: [], avisos: [],
      lidoEm: new Date().toISOString(), mensagem: 'Planilha Google não configurada (ver docs/GOOGLE_SHEETS.md).',
    };
  }
  return lerDoGoogle(data, id, cliente);
}
