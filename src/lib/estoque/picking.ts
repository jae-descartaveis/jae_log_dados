/**
 * Picking do Estoque (07/12/2026): endereçamento das posições de picking dos galpões, que antes ficava na aba
 * PICKING das planilhas "GP xx Armazenagem & Endereçamento". Tipos e regras usados na tela e no servidor (sem banco).
 *
 * Endereço = galpão . rua . prédio . nível . apartamento (ex.: 85 . 1 . 5 . 0 . 1, escrito 01-05-00-01 dentro do
 * galpão). Uma posição sem código é DISPONÍVEL. O mesmo produto pode estar em mais de uma posição.
 */

export const GALPOES = [85, 101, 661] as const;
export type Galpao = (typeof GALPOES)[number];
export const ehGalpao = (n: unknown): n is Galpao => GALPOES.includes(Number(n) as Galpao);

/** Dados do produto que vêm do SIG2000 (descrição, estoque no AMC e último recebimento). */
export interface ProdutoSig {
  codigo: string;
  descricao: string;
  /** Saldo físico no almoxarifado AMC; null = sem dado. */
  estoque: number | null;
  unidade: string | null;
  ultimaEntrada: string | null;
  ultimaEntradaQtd: number | null;
}

/** Uma posição de picking na lista. */
export interface PosicaoPicking {
  id: number;
  galpao: Galpao;
  rua: number;
  predio: number;
  nivel: number;
  apto: number;
  /** null = posição disponível. */
  codigo: string | null;
  produto: ProdutoSig | null;
  atualizadoEm: string;
  usuarioNome: string;
}

/** O que se grava de uma posição (tela, importação). */
export interface NovaPosicao {
  rua: number;
  predio: number;
  nivel: number;
  apto: number;
  codigo: string | null;
}

const dois = (n: number) => String(n).padStart(2, '0');
/** "01-05-00-01" (rua-prédio-nível-apto), como a coluna de verificação da planilha. */
export const fmtEndereco = (p: { rua: number; predio: number; nivel: number; apto: number }) => `${dois(p.rua)}-${dois(p.predio)}-${dois(p.nivel)}-${dois(p.apto)}`;
/** "85 . 1 . 5 . 0 . 1", como a coluna END da planilha. */
export const fmtEnderecoCompleto = (p: { galpao: number; rua: number; predio: number; nivel: number; apto: number }) => `${p.galpao} . ${p.rua} . ${p.predio} . ${p.nivel} . ${p.apto}`;
/** Lado da rua pelo prédio: ímpar ou par (aba LADOS DE RUA da planilha). */
export const ladoDaRua = (predio: number) => (predio % 2 === 1 ? 'ÍMPAR' : 'PAR');

/**
 * Código reduzido do SIG no formato 000000-0. Aceita o que se costuma digitar: "479-0", "4790", "0004790".
 * Devolve null se não der para montar.
 */
export function normalizarCodigo(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,6})-(\d)$/);
  if (m) return `${m[1].padStart(6, '0')}-${m[2]}`;
  if (/^\d{2,7}$/.test(s)) return `${s.slice(0, -1).padStart(6, '0')}-${s.slice(-1)}`;
  return null;
}

/** Confere os números do endereço (inteiros de 0 a 999). Devolve a mensagem de erro ou ''. */
export function erroEndereco(p: { rua: number; predio: number; nivel: number; apto: number }): string {
  for (const [nome, v] of [
    ['Rua', p.rua],
    ['Prédio', p.predio],
    ['Nível', p.nivel],
    ['Apartamento', p.apto],
  ] as const)
    if (!Number.isInteger(v) || v < 0 || v > 999) return `${nome}: informe um número inteiro de 0 a 999.`;
  return '';
}

export const fmtQtd = (n: number | null) => (n === null ? '—' : n.toLocaleString('pt-BR', { maximumFractionDigits: 3 }));
export const fmtDataIso = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
