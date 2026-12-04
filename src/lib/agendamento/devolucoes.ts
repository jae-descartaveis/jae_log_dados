import type { ItemNfe } from './nfe';

/**
 * Devoluções de item (04/12/2026): itens de uma NF-e recebida que voltam ao fornecedor. Criadas no Recebimento
 * (botão "Devolução de Item" nos itens da NF-e), listadas na aba Devoluções, com PDF no padrão do "Relatório de
 * Entrada de Mercadorias" do SIG. Tipos e textos usados na tela e no servidor (sem acesso ao banco aqui).
 */

export interface ItemDevolucao {
  nItem: number;
  codigo: string | null;
  descricao: string;
  quantidade: number;
  unidade: string;
  motivo: string;
}

/** Uma devolução na lista (com o número da NF e o fornecedor da NF-e). */
export interface Devolucao {
  id: number;
  data: string;
  chave: string;
  agendamentoId: number | null;
  criadoEm: string;
  usuarioNome: string;
  nf: number | null;
  fornecedor: string;
  itens: ItemDevolucao[];
}

/** Dados da NF-e para o PDF (cabeçalho, itens e totais), lidos de ag_nfe e ag_nfe_itens. */
export interface NotaDevolucao {
  chave: string;
  numero: number;
  serie: number | null;
  emissao: string;
  emitenteCnpj: string | null;
  emitenteNome: string | null;
  emitenteFantasia: string | null;
  natureza: string | null;
  valor: number | null;
  valorProdutos: number | null;
  frete: number | null;
  desconto: number | null;
  icms: number | null;
  icmsSt: number | null;
  ipi: number | null;
  outras: number | null;
  pesoBruto: number | null;
  pesoLiquido: number | null;
  observacoes: string | null;
  itens: ItemNfe[];
}

/** Item escolhido no Recebimento, ainda sem quantidade e motivo (pop-up da aba Devoluções). */
export interface ItemParaDevolver {
  nItem: number;
  codigo: string | null;
  descricao: string;
  unidade: string;
  quantidadeNota: number | null;
}

/** Quantidade como no documento: inteira sem casas; fracionada com até 4 casas. */
export const fmtQtd = (n: number | null) => (n === null ? '—' : n.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 4 }));

/** Texto da devolução no PDF, abaixo das observações (antes era escrito à mão). */
export const textoDevolucao = (i: ItemDevolucao) => [`Devolução ${fmtQtd(i.quantidade)} ${i.unidade} ${i.descricao}`, `Motivo: ${i.motivo}`];
