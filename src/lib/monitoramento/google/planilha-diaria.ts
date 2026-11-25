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
import type { Aviso, Entrega } from '@/lib/monitoramento/dados/tipos';
import { lerPlanilha } from '@/lib/monitoramento/importacao/parser';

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
/**
 * ID da planilha diária, tolerando o jeito de colar: tira espaços/aspas/quebras de linha e,
 * se a URL inteira foi colada, pega só o trecho entre /d/ e a barra seguinte.
 */
export function idPlanilhaDiaria(): string {
  const v = (process.env.GOOGLE_PLANILHA_DIARIA_ID ?? '').trim().replace(/^["']|["']$/g, '').trim();
  const m = v.match(/\/d\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : v;
}

/** Hoje no fuso de São Paulo (o servidor pode estar em UTC). */
export function hojeSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/**
 * Data de cada aba, corrigindo erro de digitação no nome (REGRAS, regra 48).
 * Uma aba com data no FUTURO não pode estar certa (ex.: "19-12-2026" criada em 19/11/2026):
 * ela vale para o mesmo dia no mês corrente (ou no anterior, se esse dia ainda não chegou),
 * desde que esse dia não tenha aba própria. Sem dia possível, a aba é ignorada.
 */
export function mapaDeAbas(abas: string[], hoje = hojeSaoPaulo()) {
  const porData = new Map<string, string>();
  const correcoes: { aba: string; data: string }[] = [];
  const futuras: { aba: string; iso: string }[] = [];
  for (const aba of abas) {
    const iso = isoDaAba(aba);
    if (!iso) continue;
    if (iso > hoje) futuras.push({ aba, iso });
    else if (!porData.has(iso)) porData.set(iso, aba);
  }
  for (const f of futuras) {
    const dia = f.iso.slice(8, 10);
    const mesAtual = `${hoje.slice(0, 7)}-${dia}`;
    const anterior = new Date(Date.UTC(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7) + `-${dia}`;
    // Aba de amanhã ou dos próximos dias pode ter sido criada antes, e está certa: só corrige o que estiver
    // mais de 7 dias à frente. O dia corrigido: mês corrente se o dia já chegou, senão o anterior, e só se
    // for recente (até 7 dias atrás) e ainda não tiver aba própria.
    const DIA = 86_400_000;
    const dias = (a: string, b: string) => (Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DIA;
    if (dias(f.iso, hoje) <= 7) continue;
    const candidato = mesAtual <= hoje ? mesAtual : anterior;
    const valido = !Number.isNaN(Date.parse(`${candidato}T00:00:00Z`)) && dias(hoje, candidato) <= 7;
    const alvo = valido && !porData.has(candidato) ? candidato : undefined;
    if (alvo) {
      porData.set(alvo, f.aba);
      correcoes.push({ aba: f.aba, data: alvo });
    }
  }
  return { porData, correcoes, dias: [...porData.keys()].sort().reverse() };
}

const avisoCorrecao = (aba: string, data: string) => ({
  aba,
  linha: 0,
  tipo: 'data_corrigida' as const,
  mensagem: `A aba está nomeada "${aba.trim()}" (data no futuro); tratada como ${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}. Vale corrigir o nome na planilha.`,
});

/** Monta uma pasta com só a aba do dia e passa pelo parser da importação. */
function interpretar(aba: string, linhas: Celula[][]) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), aba);
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const r = lerPlanilha(buf, { statusVazio: '', rotaOriginal: true });
  // Linha repetida idêntica (mesmo ID e mesmos números) conta uma vez só, como na importação
  // (caso real: 16/11, ID 1193762 duas vezes). IDs repetidos com dados diferentes ficam, com aviso.
  const vistas = new Map<string, Entrega>();
  const entregas: Entrega[] = [];
  const avisos = [...r.avisos];
  for (const e of r.entregas) {
    const anterior = e.idCarga ? vistas.get(e.idCarga) : undefined;
    const igual = anterior && JSON.stringify({ ...anterior, status: '' }) === JSON.stringify({ ...e, status: '' });
    if (igual) {
      avisos.push({ aba, linha: 0, tipo: 'duplicada', mensagem: `ID ${e.idCarga} (${e.rota}) aparece duas vezes com os mesmos dados; contado uma vez.` });
      continue;
    }
    if (anterior) avisos.push({ aba, linha: 0, tipo: 'duplicada', mensagem: `ID ${e.idCarga} repetido com dados diferentes (${anterior.rota} e ${e.rota}); as duas linhas aparecem.` });
    if (e.idCarga) vistas.set(e.idCarga, e);
    entregas.push(e);
  }
  return { entregas, avisos };
}

// ---------- Credenciais Google ----------
/** Cliente da conta de serviço (robô `jae-dados-leitor`), só leitura. `drive` = ler arquivos .xlsx guardados no Drive. */
export function clienteGoogle(escopos: ('sheets' | 'drive')[] = ['sheets']): JWT | null {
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
  const URL_ESCOPO = { sheets: 'https://www.googleapis.com/auth/spreadsheets.readonly', drive: 'https://www.googleapis.com/auth/drive.readonly' };
  return new JWT({ email, key: chave, scopes: escopos.map((e) => URL_ESCOPO[e]) });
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
    const mapa = mapaDeAbas((meta.data.sheets ?? []).map((s) => s.properties?.title ?? ''));
    diasDisponiveis = mapa.dias;
    const nomeReal = mapa.porData.get(data);
    if (!nomeReal) return { ...vazio, estado: 'sem_aba', diasDisponiveis, mensagem: `A planilha ainda não tem a aba ${aba}.` };

    const valores = await cliente.request<{ values?: Celula[][] }>({
      url: `${base}/values/${encodeURIComponent(`'${nomeReal.replace(/'/g, "''")}'`)}?valueRenderOption=UNFORMATTED_VALUE`,
      timeout: 20000,
    });
    const r = interpretar(aba, valores.data.values ?? []);
    // Aba com o nome errado (data no futuro): avisa no painel.
    if (nomeReal.trim() !== aba) r.avisos.unshift(avisoCorrecao(nomeReal, data));
    return { ...vazio, aba: nomeReal.trim(), estado: 'ok', diasDisponiveis, ...r };
  } catch (e) {
    const st = statusDe(e);
    if (st === 403 || st === 404) {
      return { ...vazio, estado: 'sem_acesso', diasDisponiveis, mensagem: 'A planilha ainda não está compartilhada com o robô (conta de serviço).' };
    }
    return { ...vazio, estado: 'erro', diasDisponiveis, mensagem: `Falha ao ler a planilha Google${st ? ` (código ${st})` : ''}.` };
  }
}

/**
 * Corte das 22h (item 58) e reconciliação: lê as abas dos dias pedidos (uma só chamada ao Google)
 * e devolve uma planilha .xlsx com elas, no formato da "diária", para a MESMA importação do upload.
 */
export async function planilhaDosDias(dias: string[]): Promise<{ bytes: Uint8Array; encontrados: string[]; faltando: string[] }> {
  const id = idPlanilhaDiaria();
  const cliente = clienteGoogle();
  if (!id || !cliente) throw new Error('Planilha Google não configurada (GOOGLE_PLANILHA_DIARIA_ID e credenciais; ver docs/GOOGLE_SHEETS.md).');
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}`;
  const meta = await cliente
    .request<{ sheets?: { properties?: { title?: string } }[] }>({ url: `${base}?fields=sheets.properties.title`, timeout: 30000 })
    .catch((e) => {
      const st = statusDe(e);
      if (st === 404) throw new Error('Planilha não encontrada: o ID em GOOGLE_PLANILHA_DIARIA_ID está errado (confira o trecho entre /d/ e /edit da URL).');
      if (st === 403) throw new Error('Sem permissão na planilha: compartilhe com o e-mail do robô (Leitor).');
      throw e;
    });
  const mapa = mapaDeAbas((meta.data.sheets ?? []).map((s) => s.properties?.title ?? ''));
  for (const c of mapa.correcoes) if (dias.includes(c.data)) console.log(`Aviso: ${avisoCorrecao(c.aba, c.data).mensagem}`);
  // A aba entra na planilha montada com o nome CORRETO do dia (é dele que a importação tira a data).
  const pedidos = dias.map((d) => ({ d, aba: mapa.porData.get(d) }));
  const achados = pedidos.filter((x): x is { d: string; aba: string } => !!x.aba);

  const wb = XLSX.utils.book_new();
  for (let i = 0; i < achados.length; i += 40) {
    const lote = achados.slice(i, i + 40);
    const q = lote.map((x) => `ranges=${encodeURIComponent(`'${x.aba.replace(/'/g, "''")}'`)}`).join('&');
    const r = await cliente.request<{ valueRanges?: { values?: Celula[][] }[] }>({
      url: `${base}/values:batchGet?${q}&valueRenderOption=UNFORMATTED_VALUE`,
      timeout: 60000,
    });
    lote.forEach((x, j) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(r.data.valueRanges?.[j]?.values ?? []), abaDoDia(x.d)));
  }
  const bytes = achados.length ? new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer) : new Uint8Array();
  return { bytes, encontrados: achados.map((x) => x.d), faltando: pedidos.filter((x) => !x.aba).map((x) => x.d) };
}

function lerDoArquivo(data: string, caminho: string): LeituraAoVivo {
  const aba = abaDoDia(data);
  const lidoEm = new Date().toISOString();
  const vazio = { origem: 'arquivo_teste' as const, data, aba, entregas: [], avisos: [], lidoEm };
  const arq = resolve(caminho);
  if (!existsSync(arq)) return { ...vazio, estado: 'nao_configurado', diasDisponiveis: [], mensagem: 'Arquivo de teste não encontrado.' };
  // Lê só os nomes das abas e depois só a aba do dia (o arquivo tem dezenas de abas).
  const nomes = XLSX.read(readFileSync(arq), { type: 'buffer', bookSheets: true }).SheetNames;
  const mapa = mapaDeAbas(nomes);
  const diasDisponiveis = mapa.dias;
  const nomeReal = mapa.porData.get(data);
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
  const id = idPlanilhaDiaria();
  const cliente = clienteGoogle();
  if (!id || !cliente) {
    return {
      estado: 'nao_configurado', origem: null, data, aba: abaDoDia(data), diasDisponiveis: [], entregas: [], avisos: [],
      lidoEm: new Date().toISOString(), mensagem: 'Planilha Google não configurada (ver docs/GOOGLE_SHEETS.md).',
    };
  }
  return lerDoGoogle(data, id, cliente);
}
