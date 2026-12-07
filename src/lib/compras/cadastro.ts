import type { SupabaseClient } from '@supabase/supabase-js';
import * as XLSX from 'xlsx';

/**
 * Cadastro do Compras (07/12/2026): lê a aba "matriz" do Excel de acompanhamento do setor e grava em cp_cadastro
 * (migração 0042). As colunas são achadas pelo nome do cabeçalho (a ordem pode mudar). Cada importação troca tudo.
 * A leitura roda no navegador (tela Cadastro: o Excel tem ~4,5 MB, perto do limite de envio da Vercel, então só as
 * linhas vão ao servidor) e no terminal (scripts/compras/importar-cadastro.ts).
 */

export interface LinhaCadastro {
  codigo: string;
  codigo_compras: number;
  comprador: string | null;
  prazo_dias: number | null;
  comprador_texto: string | null;
  observacao: string | null;
  fornecedor: string | null;
  familia: string | null;
  marcacao: string | null;
}

const norm = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
const txt = (v: unknown) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s && s !== '0' ? s : null;
};

/** "Ana / 25 dias" → { comprador: "Ana", prazo: 25 }. */
export function lerComprador(v: unknown): { comprador: string | null; prazo: number | null } {
  const s = txt(v);
  if (!s) return { comprador: null, prazo: null };
  const m = s.match(/^([^/]+?)\s*\/\s*(\d+)/);
  const nome = (m ? m[1] : s.split('/')[0]).trim();
  return { comprador: nome ? nome.charAt(0).toUpperCase() + nome.slice(1).toLowerCase() : null, prazo: m ? Number(m[2]) : null };
}

/** Lê o Excel e devolve as linhas do cadastro. Lança erro claro se a aba ou as colunas não estiverem lá. */
export function lerPlanilhaCadastro(arquivo: ArrayBuffer | Uint8Array): { linhas: LinhaCadastro[]; avisos: string[] } {
  const wb = XLSX.read(arquivo instanceof Uint8Array ? arquivo : new Uint8Array(arquivo), { type: 'array' });
  const nomeAba = wb.SheetNames.find((n) => norm(n) === 'matriz');
  if (!nomeAba) throw new Error(`O arquivo não tem a aba "matriz" (abas: ${wb.SheetNames.join(', ')}).`);
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nomeAba], { header: 1, defval: '' });
  const iCab = matriz.findIndex((l) => l.some((c) => norm(c) === 'codigo reduzido'));
  if (iCab < 0) throw new Error('Não achei o cabeçalho da aba "matriz" (coluna "Código Reduzido").');
  const cab = matriz[iCab].map(norm);
  const col = (...nomes: string[]) => cab.findIndex((c) => nomes.some((n) => c === n || c.startsWith(n)));
  const c = {
    filial: col('filial'),
    compras: col('codigo compras'),
    comprador: col('comprador'),
    reduzido: col('codigo reduzido'),
    observacao: col('observacao'),
    fornecedor: col('fornecedor'),
    familia: col('familia'),
  };
  const faltam = Object.entries(c)
    .filter(([k, i]) => i < 0 && k !== 'filial')
    .map(([k]) => k);
  if (faltam.length) throw new Error(`Colunas não encontradas na aba "matriz": ${faltam.join(', ')}.`);

  const avisos: string[] = [];
  const vistos = new Map<string, LinhaCadastro>();
  for (const [n, l] of matriz.slice(iCab + 1).entries()) {
    const codigo = String(l[c.reduzido] ?? '').trim();
    if (!/^\d{6}-\d$/.test(codigo)) continue;
    const grupo = Number(l[c.compras]);
    if (!Number.isInteger(grupo) || grupo <= 0) {
      avisos.push(`Linha ${iCab + n + 2}: ${codigo} sem Código Compras, ignorado.`);
      continue;
    }
    const { comprador, prazo } = lerComprador(l[c.comprador]);
    if (vistos.has(codigo)) avisos.push(`${codigo} aparece mais de uma vez; ficou a última linha.`);
    vistos.set(codigo, {
      codigo,
      codigo_compras: grupo,
      comprador,
      prazo_dias: prazo,
      comprador_texto: txt(l[c.comprador]),
      observacao: txt(l[c.observacao]),
      fornecedor: txt(l[c.fornecedor]),
      familia: txt(l[c.familia]),
      marcacao: c.filial >= 0 ? txt(l[c.filial]) : null,
    });
  }
  if (!vistos.size) throw new Error('Nenhum item com código reduzido na aba "matriz".');
  return { linhas: [...vistos.values()], avisos };
}

/** Confere as linhas que chegam da tela (não confia no navegador). */
export function validarLinhas(v: unknown): LinhaCadastro[] {
  if (!Array.isArray(v) || !v.length || v.length > 20000) throw new Error('Cadastro vazio ou grande demais.');
  const t = (x: unknown, max = 300) => (x === null || x === undefined || String(x).trim() === '' ? null : String(x).trim().slice(0, max));
  return v.map((l, n) => {
    const codigo = String(l?.codigo ?? '').trim();
    const grupo = Number(l?.codigo_compras);
    if (!/^\d{6}-\d$/.test(codigo) || !Number.isInteger(grupo) || grupo <= 0) throw new Error(`Linha ${n + 1} inválida.`);
    const prazo = Number(l?.prazo_dias);
    return {
      codigo,
      codigo_compras: grupo,
      comprador: t(l?.comprador, 60),
      prazo_dias: Number.isInteger(prazo) && prazo > 0 ? prazo : null,
      comprador_texto: t(l?.comprador_texto, 120),
      observacao: t(l?.observacao, 500),
      fornecedor: t(l?.fornecedor, 200),
      familia: t(l?.familia, 120),
      marcacao: t(l?.marcacao, 60),
    };
  });
}

/** Troca o cadastro inteiro (chave secreta, só no servidor/robô) e registra a importação. */
export async function gravarCadastro(sb: SupabaseClient, linhas: LinhaCadastro[], info: { arquivo: string; usuario: string }) {
  const { error } = await sb.from('cp_cadastro').delete().neq('codigo', '');
  if (error) throw new Error(`cp_cadastro: ${error.message}`);
  const agora = new Date().toISOString();
  for (let i = 0; i < linhas.length; i += 1000) {
    const { error: e } = await sb.from('cp_cadastro').insert(linhas.slice(i, i + 1000).map((l) => ({ ...l, importado_em: agora })));
    if (e) throw new Error(`cp_cadastro: ${e.message}`);
  }
  const grupos = new Set(linhas.map((l) => l.codigo_compras)).size;
  await sb.from('cp_cadastro_importacoes').insert({ arquivo: info.arquivo, itens: linhas.length, grupos, usuario: info.usuario });
  return { itens: linhas.length, grupos };
}
