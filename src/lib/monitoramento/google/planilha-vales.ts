/**
 * Planilha Google "VALES (ACOMPANHAMENTO)" (itens 47 e 54): uma aba por dia, nome "DD-MM" (sem ano; às vezes
 * com espaços, como "16 - 11"). Cabeçalho: SEQ/COLUNA 1/QTD | MOTORISTA | PLACA | AJUDANTE(S) | CÓDIGO |
 * CLIENTE | ROTA | STATUS | MOTIVO POR NÃO TER REALIZADO (ou OBSERVAÇÃO) | TRATATIVA.
 * STATUS: SIM = vale realizado; NÃO = não realizado (com motivo); vazio = sem retorno ainda.
 * A planilha começa a ser preenchida ao longo do dia: o Ao vivo lê a aba de hoje direto (cache de 45 s).
 */
import type { Aviso } from '@/lib/monitoramento/dados/tipos';
import { chave, texto } from '@/lib/monitoramento/regras/normalizacao';
import { INICIO_VALES, placaChave, type LeituraVales, type Vale } from '@/lib/monitoramento/dados/vales';
import { clienteGoogle, hojeSaoPaulo } from './planilha-diaria';

export { placaChave, type LeituraVales, type Vale };

export function idPlanilhaVales(): string {
  const v = (process.env.GOOGLE_PLANILHA_VALES_ID ?? '').trim().replace(/^["']|["']$/g, '').trim();
  const m = v.match(/\/d\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : v;
}

/**
 * Data da aba "DD-MM" (ou "DD-MM-AAAA"). Sem ano: o ano de hoje; se isso cair mais de 7 dias no futuro,
 * é do ano anterior (ex.: aba "28-12" lida em janeiro).
 */
export function isoDaAbaVale(nome: string, hoje = hojeSaoPaulo()): string | null {
  const m = nome.replace(/\s+/g, '').match(/^(\d{1,2})-(\d{1,2})(?:-(\d{4}))?$/);
  if (!m) return null;
  const [dd, mm] = [m[1].padStart(2, '0'), m[2].padStart(2, '0')];
  if (Number(mm) < 1 || Number(mm) > 12 || Number(dd) < 1 || Number(dd) > 31) return null;
  if (m[3]) return `${m[3]}-${mm}-${dd}`;
  let ano = Number(hoje.slice(0, 4));
  const limite = new Date(Date.parse(`${hoje}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  if (`${ano}-${mm}-${dd}` > limite) ano--;
  return `${ano}-${mm}-${dd}`;
}

async function pedir<T>(url: string): Promise<T> {
  const id = idPlanilhaVales();
  const c = clienteGoogle(['sheets']);
  if (!id || !c) throw new Error('Planilha de vales não configurada (GOOGLE_PLANILHA_VALES_ID e credenciais do robô).');
  try {
    return (await c.request<T>({ url: `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}${url}` })).data;
  } catch (e) {
    const st = Number((e as { response?: { status?: number } }).response?.status);
    if (st === 404) throw new Error('Planilha de vales não encontrada: confira GOOGLE_PLANILHA_VALES_ID.');
    if (st === 403) throw new Error('Sem acesso à planilha de vales: compartilhe com o robô jae-dados-leitor.');
    throw e;
  }
}

/** Dia → nome da aba (a primeira aba de cada dia vale; cópias e nomes fora do padrão ficam de fora). */
async function abasPorDia(hoje: string) {
  const meta = await pedir<{ sheets: { properties: { title: string } }[] }>('?fields=sheets.properties.title');
  const porDia = new Map<string, string>();
  for (const s of meta.sheets) {
    const iso = isoDaAbaVale(s.properties.title, hoje);
    if (iso && !porDia.has(iso)) porDia.set(iso, s.properties.title);
  }
  return porDia;
}

const statusDe = (v: unknown): Vale['status'] => {
  const t = chave(v);
  return t === 'SIM' ? 'SIM' : t === 'NAO' ? 'NÃO' : null;
};

/** Interpreta uma aba (linhas cruas) como vales do dia. */
function interpretar(data: string, aba: string, linhas: unknown[][], avisos: Aviso[]): Vale[] {
  const ih = linhas.findIndex((l) => l.some((x) => chave(x) === 'MOTORISTA'));
  if (ih < 0) {
    avisos.push({ aba, linha: 0, tipo: 'rejeitada', mensagem: `Aba "${aba}" sem a linha de cabeçalho (MOTORISTA); dia ignorado.` });
    return [];
  }
  const h = linhas[ih].map((x) => chave(x));
  const col = (re: RegExp) => h.findIndex((x) => re.test(x));
  const i = {
    seq: col(/^(SEQ\.?|COLUNA ?1|QTD)$/),
    motorista: col(/^MOTORISTA$/),
    placa: col(/^PLACA$/),
    ajudante: col(/^AJUDANTES?$/),
    codigo: col(/^CODIGO$/),
    cliente: col(/^CLIENTE$/),
    rota: col(/^ROTA$/),
    status: col(/^STATUS$/),
    motivo: col(/^(MOTIVO|OBSERVACAO)/),
    tratativa: col(/^TRATATIVA$/),
  };
  const val = (l: unknown[], k: keyof typeof i) => (i[k] >= 0 ? texto(l[i[k]]) : '');
  const vistos = new Map<string, number>();
  const r: Vale[] = [];
  for (const l of linhas.slice(ih + 1)) {
    const motorista = val(l, 'motorista');
    const codigoBruto = val(l, 'codigo');
    // Linha de vale precisa de motorista, placa ou cliente. Linhas só com um número em CÓDIGO são o rodapé de
    // totais da aba (ex.: 57 / 43 / 14 em 19/11) e não contam.
    if (!motorista && !val(l, 'placa') && !val(l, 'cliente')) continue;
    const codigo = codigoBruto || 'SEM CÓDIGO';
    const n = (vistos.get(codigo) ?? 0) + 1;
    vistos.set(codigo, n);
    const seq = Number(i.seq >= 0 ? l[i.seq] : NaN);
    r.push({
      data,
      codigo,
      n,
      seq: Number.isFinite(seq) ? seq : null,
      motorista,
      placa: val(l, 'placa'),
      ajudante: val(l, 'ajudante'),
      cliente: val(l, 'cliente'),
      rota: val(l, 'rota'),
      status: statusDe(i.status >= 0 ? l[i.status] : ''),
      motivo: val(l, 'motivo'),
      tratativa: val(l, 'tratativa'),
    });
  }
  return r;
}

/** Lê os vales dos dias pedidos (AAAA-MM-DD). Dias sem aba ficam de fora de `lidos`. */
export async function lerVales(dias: string[], hoje = hojeSaoPaulo()) {
  const porDia = await abasPorDia(hoje);
  // Régua base: nada antes de 22/09/2026.
  const pares = dias.filter((d) => d >= INICIO_VALES && porDia.has(d)).map((d) => [d, porDia.get(d)!] as const);
  const avisos: Aviso[] = [];
  const vales: Vale[] = [];
  for (let k = 0; k < pares.length; k += 40) {
    const lote = pares.slice(k, k + 40);
    const ranges = lote.map(([, aba]) => `ranges=${encodeURIComponent(`'${aba.replace(/'/g, "''")}'!A1:L600`)}`).join('&');
    const r = await pedir<{ valueRanges: { values?: unknown[][] }[] }>(`/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE`);
    r.valueRanges.forEach((vr, j) => vales.push(...interpretar(lote[j][0], lote[j][1], vr.values ?? [], avisos)));
  }
  return { vales, avisos, lidos: pares.map(([d]) => d) };
}

const CACHE_MS = 45_000;
const cache = new Map<string, { em: number; r: Promise<LeituraVales> }>();

/** Vales de UM dia lidos agora do Google (Ao vivo). Cache curto para várias telas abertas não repetirem a leitura. */
export function lerValesDoDia(data: string, forcar = false): Promise<LeituraVales> {
  const c = cache.get(data);
  if (!forcar && c && Date.now() - c.em < CACHE_MS) return c.r;
  const r = (async (): Promise<LeituraVales> => {
    const lidoEm = new Date().toISOString();
    if (!idPlanilhaVales()) return { estado: 'nao_configurado', data, aba: '', vales: [], lidoEm, mensagem: 'Planilha de vales não configurada.' };
    try {
      const porDia = await abasPorDia(hojeSaoPaulo());
      const aba = porDia.get(data);
      if (!aba) return { estado: 'sem_aba', data, aba: '', vales: [], lidoEm, mensagem: 'A aba de vales deste dia ainda não existe.' };
      const { vales } = await lerVales([data]);
      return { estado: 'ok', data, aba, vales, lidoEm };
    } catch (e) {
      return { estado: 'erro', data, aba: '', vales: [], lidoEm, mensagem: (e as Error).message };
    }
  })();
  cache.set(data, { em: Date.now(), r });
  return r;
}
