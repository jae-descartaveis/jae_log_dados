/**
 * Planilha Google do SAC, aba OCORRENCIAS (pedido de 01/12/2026): uma linha por produto com problema numa NF.
 * Cabeçalho: NOTA FISCAL | (data, 2ª coluna) | CÓD. CLIENTE | RAZÃO SOCIAL | NOTA FISCAL | MOTIVO | PRODUTO |
 * CÓDIGO DO PRODUTO | QUANTIDADE | VALOR UNITARIO | VALOR TOTAL | SETOR | CONCLUSÃO | ... | PLACA | ... |
 * CAUSADOR | ... | STATUS_SAC. As colunas são achadas pelo nome; a data é a 2ª coluna.
 * Só entram ocorrências de 22/09/2026 em diante (régua base).
 */
import type { Aviso } from '@/lib/monitoramento/dados/tipos';
import { INICIO_OCORRENCIAS, nfChave, type Ocorrencia } from '@/lib/monitoramento/dados/ocorrencias';
import { chave, texto } from '@/lib/monitoramento/regras/normalizacao';
import { clienteGoogle, hojeSaoPaulo } from './planilha-diaria';

export function idPlanilhaOcorrencias(): string {
  const v = (process.env.GOOGLE_PLANILHA_OCORRENCIAS_ID ?? '').trim().replace(/^["']|["']$/g, '').trim();
  const m = v.match(/\/d\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : v;
}

type Celula = string | number | boolean | null;

async function pedir<T>(caminho: string): Promise<T> {
  const id = idPlanilhaOcorrencias();
  const c = clienteGoogle(['sheets']);
  if (!id || !c) throw new Error('Planilha de ocorrências não configurada (GOOGLE_PLANILHA_OCORRENCIAS_ID e credenciais do robô).');
  try {
    return (await c.request<T>({ url: `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}${caminho}`, timeout: 60000 })).data;
  } catch (e) {
    const st = Number((e as { response?: { status?: number } }).response?.status);
    if (st === 404) throw new Error('Planilha de ocorrências não encontrada: confira GOOGLE_PLANILHA_OCORRENCIAS_ID.');
    if (st === 403) throw new Error('Sem acesso à planilha de ocorrências: compartilhe com o robô jae-dados-leitor.');
    throw e;
  }
}

/** Data em número serial (Sheets/Excel) ou texto DD/MM/AAAA → AAAA-MM-DD. */
function dataIso(v: Celula): string | null {
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86_400_000)).toISOString().slice(0, 10);
  const m = String(v ?? '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const [dd, mm] = [m[1].padStart(2, '0'), m[2].padStart(2, '0')];
  if (Number(mm) < 1 || Number(mm) > 12 || Number(dd) < 1 || Number(dd) > 31) return null;
  return `${m[3]}-${mm}-${dd}`;
}

function numero(v: Celula): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = String(v ?? '').replace(/R\$|\s/g, '');
  if (!t || t === '-') return null;
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
  return Number.isFinite(n) ? n : null;
}

export interface LeituraOcorrencias {
  aba: string;
  ocorrencias: Ocorrencia[];
  avisos: Aviso[];
  /** Linhas com NF lidas na aba (todas as datas). */
  linhas: number;
}

export async function lerOcorrencias(hoje = hojeSaoPaulo()): Promise<LeituraOcorrencias> {
  const meta = await pedir<{ sheets: { properties: { title: string } }[] }>('?fields=sheets.properties.title');
  const aba = meta.sheets.map((s) => s.properties.title).find((t) => chave(t) === 'OCORRENCIAS');
  if (!aba) throw new Error('A planilha não tem a aba OCORRENCIAS.');
  const r = await pedir<{ values?: Celula[][] }>(
    `/values/${encodeURIComponent(`'${aba.replace(/'/g, "''")}'!A1:AF`)}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`,
  );
  const v = r.values ?? [];
  const avisos: Aviso[] = [];
  const h = (v[0] ?? []).map((x) => chave(x));
  const col = (re: RegExp) => h.findIndex((x) => re.test(x));
  const i = {
    nf: col(/^NOTA FISCAL$/),
    nf2: h.findIndex((x, k) => k > 0 && /^NOTA FISCAL$/.test(x)),
    clienteCodigo: col(/^COD\.? CLIENTE$/),
    cliente: col(/^RAZAO SOCIAL$/),
    motivo: col(/^MOTIVO$/),
    produto: col(/^PRODUTO$/),
    codigoProduto: col(/^CODIGO DO PRODUTO$/),
    quantidade: col(/^QUANTIDADE$/),
    valorTotal: col(/^VALOR TOTAL$/),
    setor: col(/^SETOR$/),
    conclusao: col(/^CONCLUSAO$/),
    causador: col(/^CAUSADOR$/),
    placa: col(/^PLACA$/),
    statusSac: col(/^STATUS_SAC$/),
  };
  if (i.nf < 0 || i.motivo < 0) throw new Error('Aba OCORRENCIAS sem as colunas NOTA FISCAL e MOTIVO na 1ª linha.');
  const IDATA = 1;
  const limite = new Date(Date.parse(`${hoje}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  const pega = (l: Celula[], k: number) => (k >= 0 ? l[k] ?? null : null);
  const ocorrencias: Ocorrencia[] = [];
  const contagem = new Map<string, number>();
  let linhas = 0;
  v.slice(1).forEach((l, idx) => {
    const nf = nfChave(pega(l, i.nf)) || nfChave(pega(l, i.nf2));
    if (!nf) return;
    linhas++;
    const data = dataIso(pega(l, IDATA));
    if (!data || data > limite) {
      if (data && data > limite) avisos.push({ aba, linha: idx + 2, tipo: 'rejeitada', mensagem: `Linha ${idx + 2}: data ${data} no futuro (NF ${nf}); ignorada.` });
      else if (!data && String(pega(l, IDATA) ?? '').trim()) avisos.push({ aba, linha: idx + 2, tipo: 'rejeitada', mensagem: `Linha ${idx + 2}: data inválida (NF ${nf}); ignorada.` });
      return;
    }
    if (data < INICIO_OCORRENCIAS) return;
    const k = `${data}|${nf}`;
    const n = (contagem.get(k) ?? 0) + 1;
    contagem.set(k, n);
    ocorrencias.push({
      data,
      nf,
      n,
      clienteCodigo: String(pega(l, i.clienteCodigo) ?? '').trim(),
      cliente: texto(pega(l, i.cliente)),
      motivo: texto(pega(l, i.motivo)),
      produto: texto(pega(l, i.produto)),
      codigoProduto: String(pega(l, i.codigoProduto) ?? '').trim(),
      quantidade: numero(pega(l, i.quantidade)),
      // Fórmula da planilha (qtd × unitário) vem com resto de ponto flutuante (124.80000000000001): centavos.
      valorTotal: ((v) => (v === null ? null : Math.round(v * 100) / 100))(numero(pega(l, i.valorTotal))),
      setor: texto(pega(l, i.setor)),
      conclusao: texto(pega(l, i.conclusao)),
      causador: texto(pega(l, i.causador)),
      placa: texto(pega(l, i.placa)),
      statusSac: texto(pega(l, i.statusSac)),
    });
  });
  return { aba, ocorrencias, avisos, linhas };
}
