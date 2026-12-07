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
  /** Marcada como analisada (administrador ou Operador + Fiscal, 04/12/2026); null = ainda não. */
  analisadaEm: string | null;
  analisadaPorNome: string | null;
  /** Descida (07/12/2026): PDFs revisados que voltaram para esta devolução, do mais novo para o mais antigo. */
  retornos: RetornoDevolucao[];
}

/** Descida (07/12/2026): PDF revisado anexado a uma devolução que subiu. O arquivo fica no Storage. */
export interface RetornoDevolucao {
  id: number;
  nomeArquivo: string;
  tamanho: number;
  observacao: string;
  enviadoEm: string;
  enviadoPor: string | null;
  usuarioNome: string;
}

/**
 * Linha do tempo da devolução (07/12/2026). Cada ponto diz se a etapa já foi feita, por quem e quando.
 * Para um ponto novo, acrescente um item aqui (na ordem em que acontece); a tela desenha a partir desta lista.
 */
export interface EtapaDevolucao {
  chave: string;
  nome: string;
  /** null = etapa ainda não feita. */
  feita: (x: Devolucao) => { em: string; por: string } | null;
}

export const ETAPAS_DEVOLUCAO: EtapaDevolucao[] = [
  // Logística registra a devolução e ela sobe para revisão.
  { chave: 'logistica', nome: 'Logística', feita: (x) => ({ em: x.criadoEm, por: x.usuarioNome }) },
  // Fiscal devolve o PDF revisado (descida); vale o mais novo.
  { chave: 'fiscal', nome: 'Fiscal', feita: (x) => (x.retornos[0] ? { em: x.retornos[0].enviadoEm, por: x.retornos[0].usuarioNome } : null) },
];

/** Tamanho máximo do PDF revisado (o mesmo limite do bucket, migração 0039). */
export const RETORNO_MAX_BYTES = 20 * 1024 * 1024;

/** Quem marca a devolução como analisada: administrador do Agendamento ou Operador + Fiscal (04/12/2026). */
export const podeAnalisarDevolucao = (u: { papel: string; fiscalAgendamento: boolean }) => u.papel === 'admin' || u.fiscalAgendamento;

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
  /** Dados do SIG2000 para o PDF (null: nota ainda não lançada no SIG, ou SIG fora do ar). */
  sig?: SigNota | null;
}

/**
 * Dados do SIG2000 que o XML não tem (04/12/2026). Estoque e custos são os de HOJE (a API não guarda o histórico),
 * por isso o PDF chama as colunas de "Estoque hoje" e "Custo hoje" em vez de inicial/final e anterior.
 */
export interface SigNota {
  fornecedorCod: number | null;
  modoCobranca: string | null;
  prazoPagamento: string | null;
  /** Por número do item da NF-e (o mesmo NFE_ITEM no SIG). */
  itens: Record<number, SigItem>;
}

export interface SigItem {
  codigo: string | null;
  descricao: string | null;
  estoqueHoje: number | null;
  unidadeEstoque: string | null;
  custoUnitario: number | null;
  custoMedio: number | null;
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

/**
 * Descrição do item sem o "rabo" que alguns fornecedores põem no XML (04/12/2026): a partir de GTIN ou FSC
 * (certificação, lote, validade) e os tracinhos soltos do fim. Ex.: "GUARD EMBA 40X11,5 CX/1000UN (500X2) GTIN LISO -
 * FSC CERT FSC MISTO 70% CU-COC-844891 -  -" vira "GUARD EMBA 40X11,5 CX/1000UN (500X2)". Aplicada na exibição, então
 * vale também para as devoluções já gravadas.
 */
export const descricaoCurta = (d: string | null | undefined) =>
  (d ?? '')
    .replace(/\s+\bGTIN\b.*$/i, '')
    .replace(/\s*-?\s*\bFSC\b.*$/i, '')
    .replace(/(\s*-)+\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim() || (d ?? '').trim();

/** Texto da devolução no PDF, abaixo das observações (antes era escrito à mão). */
export const textoDevolucao = (i: ItemDevolucao) => [`Devolução ${fmtQtd(i.quantidade)} ${i.unidade} ${descricaoCurta(i.descricao)}`, `Motivo: ${i.motivo}`];
