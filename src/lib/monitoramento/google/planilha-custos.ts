/**
 * "PLANILHA DE CUSTOS DIARIO" (item 78): pedágio, estacionamento, abastecimento e demais custos da
 * equipe na rua. Fica no Google Drive como ARQUIVO .xlsx (não é planilha Google nativa), então a
 * API do Sheets não lê: o arquivo inteiro é baixado pela API do Drive (escopo drive.readonly).
 *
 * Formato (desde 22/09/2026): uma aba por dia "DD-MM-AAAA"; título na linha 1; cabeçalho
 * AJUDANTE | VALOR | UTILIZADO | TROCO | CUSTO | OBSERVAÇÃO | RECEBIDO; última linha = total.
 * Custo real = UTILIZADO (decisão de 19/11/2026); todos os tipos de custo entram.
 * OBSERVAÇÃO e RECEBIDO não são guardados.
 */
import * as XLSX from 'xlsx';
import { chave, pessoa, texto } from '@/lib/monitoramento/regras/normalizacao';
import type { Aviso } from '@/lib/monitoramento/dados/tipos';
import { clienteGoogle, mapaDeAbas } from './planilha-diaria';

export interface LancamentoCusto {
  data: string;
  pessoa: string;
  tipo: string;
  seq: number;
  valor: number | null;
  utilizado: number | null;
  troco: number | null;
}

export function idPlanilhaCustos(): string {
  const v = (process.env.GOOGLE_PLANILHA_CUSTOS_ID ?? '').trim().replace(/^["']|["']$/g, '').trim();
  const m = v.match(/\/d\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : v;
}

/** Baixa o .xlsx da planilha de custos pelo Drive. */
export async function baixarPlanilhaCustos(): Promise<Buffer> {
  const id = idPlanilhaCustos();
  const cliente = clienteGoogle(['drive']);
  if (!id || !cliente) throw new Error('Planilha de custos não configurada (GOOGLE_PLANILHA_CUSTOS_ID e credenciais do robô).');
  try {
    const r = await cliente.request<ArrayBuffer>({
      url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`,
      responseType: 'arraybuffer',
    });
    return Buffer.from(r.data);
  } catch (e) {
    const st = Number((e as { response?: { status?: number } }).response?.status);
    if (st === 404) throw new Error('Planilha de custos não encontrada: confira GOOGLE_PLANILHA_CUSTOS_ID e se o arquivo está compartilhado com o robô.');
    if (st === 403) throw new Error('Sem acesso à planilha de custos: compartilhe com o robô e confira se a Google Drive API está ativada no projeto.');
    throw e;
  }
}

const numero = (v: unknown): number | null => {
  if (v === '' || v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  const s = String(v).replace(/[R$\s]/g, '');
  if (!s || s === '-') return null;
  const n = parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};

/** Lê os lançamentos dos dias pedidos (AAAA-MM-DD). Dias sem aba ficam de fora de `lidos`. */
export function lerCustos(arquivo: Buffer | ArrayBuffer, dias: string[], hoje?: string) {
  const wb = XLSX.read(arquivo, { type: arquivo instanceof ArrayBuffer ? 'array' : 'buffer' });
  // Nomes com espaço perdido ("03 -03-2026") são tolerados; cópias ("Cópia de ...") não.
  const limpo = new Map(wb.SheetNames.map((n) => [n.replace(/\s+/g, ''), n]));
  const { porData, correcoes } = mapaDeAbas([...limpo.keys()], hoje);
  const lancamentos: LancamentoCusto[] = [];
  const avisos: Aviso[] = [];
  const lidos: string[] = [];
  for (const dia of dias) {
    const nomeLimpo = porData.get(dia);
    if (!nomeLimpo) continue;
    const aba = limpo.get(nomeLimpo)!;
    const corr = correcoes.find((c) => c.aba === nomeLimpo);
    if (corr) avisos.push({ aba, linha: 0, tipo: 'data_corrigida', mensagem: `Aba "${aba}" (data no futuro) tratada como ${dia}.` });
    const m = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[aba], { header: 1, defval: '' });
    const ih = m.findIndex((l) => l.some((x) => chave(x) === 'VALOR'));
    if (ih < 0) {
      avisos.push({ aba, linha: 0, tipo: 'rejeitada', mensagem: `Aba "${aba}" sem a linha de cabeçalho (VALOR); dia ignorado.` });
      continue;
    }
    lidos.push(dia);
    const h = m[ih].map((x) => chave(x));
    const iN = h.findIndex((x) => /^(AJUDANTE|NOME|MOTORISTA)/.test(x));
    const iV = h.indexOf('VALOR'), iU = h.indexOf('UTILIZADO'), iT = h.indexOf('TROCO'), iC = h.indexOf('CUSTO');
    const seqs = new Map<string, number>();
    m.slice(ih + 1).forEach((l, k) => {
      const bruto = texto(l[iN]);
      // Linha de total: nome vazio, "R$" ou um número.
      if (!bruto || /^R\$|^TOTAL/.test(bruto) || /^[\d.,]+$/.test(bruto)) return;
      const nome = pessoa(bruto).nome;
      const tipo = texto(l[iC]) || 'SEM TIPO';
      const valor = numero(l[iV]), utilizado = iU >= 0 ? numero(l[iU]) : null, troco = iT >= 0 ? numero(l[iT]) : null;
      if (valor === null && utilizado === null) return; // nome sem valor nenhum: linha em branco
      const s = (seqs.get(`${chave(nome)}|${tipo}`) ?? 0) + 1;
      seqs.set(`${chave(nome)}|${tipo}`, s);
      lancamentos.push({ data: dia, pessoa: nome, tipo, seq: s, valor, utilizado, troco });
      if (iU >= 0 && utilizado === null) avisos.push({ aba, linha: ih + 2 + k, tipo: 'informativo', mensagem: `Linha ${ih + 2 + k}: UTILIZADO vazio (custo ainda não informado).` });
    });
  }
  return { lancamentos, avisos, lidos };
}
