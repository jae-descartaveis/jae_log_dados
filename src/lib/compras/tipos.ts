/** Compras (07/12/2026): tipos e cores usados no cálculo e nas telas (sem acesso ao banco aqui). */

export const POSICOES = ['RUPTURA', 'CRÍTICO', 'ATENÇÃO', 'ESTOQUE OK', 'EXCESSO', 'VENDA CASADA', 'NOVO'] as const;
export type Posicao = (typeof POSICOES)[number];

/** Cores das posições: as mesmas do artefato original (os gráficos do Compras mantêm as cores). */
export const COR_POSICAO: Record<Posicao, string> = {
  RUPTURA: '#c23b32',
  CRÍTICO: '#e07b2a',
  ATENÇÃO: '#e3b02f',
  'ESTOQUE OK': '#2f8a66',
  EXCESSO: '#4a6fa5',
  'VENDA CASADA': '#8b6bb1',
  NOVO: '#8a94a3',
};
/** Paleta dos compradores e curvas nos gráficos (ordem do artefato). */
export const COR_SERIES = ['#17594a', '#4a6fa5', '#e07b2a', '#2f8a66', '#8b6bb1', '#e3b02f', '#c23b32'];

export const CURVAS = ['A', 'B', 'C'] as const;
export type Curva = (typeof CURVAS)[number];

/** Um grupo IQS (Código Compras) já calculado, como a tela mostra. */
export interface ItemCompras {
  /** Código Compras (IQS). */
  grupo: number;
  /** Código e nome exibidos: do item com mais pendente; sem pendente, do de maior venda. */
  codigo: string;
  descricao: string;
  /** Itens do grupo (códigos reduzidos). */
  itens: string[];
  comprador: string;
  familia: string;
  fornecedor: string;
  observacao: string;
  curva: Curva;
  posicao: Posicao;
  estoque: number;
  /** Estoque × custo de aquisição, somado item a item. */
  estoqueValor: number;
  pendentes: number;
  mediaDiaria: number;
  diasEstoque: number | null;
  /** (estoque + pendentes) ÷ média diária. */
  diasComPendentes: number | null;
  /** Unidades vendidas nos meses da tela (o último é o mês atual, parcial). */
  vendas: number[];
  /** Valor vendido (R$) nos mesmos meses. */
  vendasValor: number[];
  /** Meses com venda, dos 7. */
  mesesComVenda: number;
  /** Venda atípica: média dos meses de base e o valor comparado (projeção do mês atual ou último mês fechado). */
  mediaBase: number;
  comparado: number;
  /** Prazo de movimentação do comprador na planilha ("Ana / 25 dias"), mostrado como LT na lista de compra. */
  leadTime: number | null;
  /** Dias desde a última venda (até o dia da tela). */
  semVendaDias: number | null;
  /** Mês atual projetado (vendido até ontem ÷ dias úteis passados × dias úteis do mês). */
  projecao: number;
  comprar: boolean;
  /** Quanto comprar para cobrir o lead time (40 + 5 dias), descontando estoque e pendentes. */
  sugestao: number;
  atipica: '' | 'up' | 'down';
  encalhe: '' | 'ENCALHADO' | 'SEM GIRO' | 'ENTRADA ANTIGA';
  ultimaEntrada: string | null;
  ultimaVenda: string | null;
  /** Próxima chegada prevista (de hoje em diante). */
  chegada: string | null;
}

/** Linha de pedido em aberto com previsão de entrega (código do cadastro). */
export interface Chegada {
  data: string;
  codigo: string;
  grupo: number;
  descricao: string;
  comprador: string;
  familia: string;
  fornecedor: string;
  quantidade: number;
}

/** O que o painel mostra (07/12/2026): um dia (AAAA-MM-DD) ou um mês (AAAA-MM). */
export type Referencia = { tipo: 'dia'; valor: string } | { tipo: 'mes'; valor: string };
/** Dias e meses com estoque guardado, do mais novo para o mais antigo. */
export interface OpcoesReferencia {
  dias: string[];
  meses: string[];
}
/** Dias com detalhe diário (estoque e vendas por dia); igual à compactação de cp_compactar (migração 0038). */
export const DIAS_DETALHADOS = 60;

export interface DadosCompras {
  hoje: string;
  referencia: Referencia;
  /** true quando não é o dia de hoje: pendentes, custo e última entrada/venda continuam sendo os de agora. */
  historico: boolean;
  /** Dia do retrato de estoque usado. */
  dataEstoque: string | null;
  meses: string[];
  compradores: string[];
  itens: ItemCompras[];
  /** Dias úteis: do período da média, passados no mês atual, do mês atual inteiro e de cada um dos 7 meses. */
  diasUteis: { media: number; mesPassados: number; mes: number; porMes: number[] };
  /** Venda atípica: true = projeção do mês atual × 6 fechados; false = último fechado × 5 anteriores (até o 5º dia útil). */
  atipicaMesAtual: boolean;
  /** Linhas de pedido em aberto com previsão de hoje em diante (Previsão de chegada). */
  chegadas: Chegada[];
  ultimaColeta: string | null;
  ultimoCadastro: { em: string; arquivo: string; itens: number } | null;
}

/** Fora do filtro "Todos" (regra do artefato): têm filtro próprio. */
export const FORA_DO_TODOS = ['Sharlene'];
export const SEM_COMPRADOR = 'Sem comprador';
/** Ordem dos compradores no artefato original (filtro, gráficos e cores); nomes novos entram antes da Sharlene. */
export const ORDEM_COMPRADORES = ['Ana', 'Queiroz', 'Ricardo', 'Dayana', 'Zé', 'Sharlene'];
/** Ordem das linhas da Evolução mensal por comprador no artefato original. */
export const ORDEM_EVOLUCAO = ['Ana', 'Queiroz', 'Ricardo', 'Sharlene', 'Dayana', 'Zé'];
