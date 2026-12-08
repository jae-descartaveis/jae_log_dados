/**
 * Divergências Picking (planilha) × WMS (08/12/2026): tipos e textos, sem acesso a banco. A planilha é a base
 * consolidada; a comparação só roda quando alguém clica em "Comparar com o WMS" (nada automático).
 */
import type { Galpao } from './picking';

export type TipoDivergencia = 'nao_existe' | 'produto_diferente' | 'disponivel_ocupado' | 'sem_saldo' | 'so_wms';
export type SituacaoDivergencia = 'aberta' | 'planilha' | 'wms' | 'resolvida';

export const TIPOS: { id: TipoDivergencia; nome: string; explica: string }[] = [
  { id: 'produto_diferente', nome: 'Produto diferente', explica: 'A planilha diz um produto e o WMS tem outro produto com saldo no endereço.' },
  { id: 'disponivel_ocupado', nome: 'Disponível × WMS ocupado', explica: 'A planilha diz DISPONÍVEL e o WMS tem produto com saldo no endereço.' },
  { id: 'sem_saldo', nome: 'Sem saldo no WMS', explica: 'A planilha diz um produto e o endereço está vazio no WMS.' },
  { id: 'nao_existe', nome: 'Endereço não existe no WMS', explica: 'O endereço do Picking não está cadastrado no WMS.' },
  { id: 'so_wms', nome: 'Picking só no WMS', explica: 'Endereço de nível 0 com saldo no WMS que não está na planilha.' },
];
export const NOME_TIPO = Object.fromEntries(TIPOS.map((t) => [t.id, t.nome])) as Record<TipoDivergencia, string>;

export const NOME_SITUACAO: Record<SituacaoDivergencia, string> = {
  aberta: 'Abertas',
  planilha: 'Planilha certa: corrigir no WMS',
  wms: 'WMS certo: Picking corrigido',
  resolvida: 'Resolvidas no WMS',
};

export interface ProdutoWmsDiv {
  codigo: string;
  descricao: string;
  saldo: number;
  um: string;
}

export interface Divergencia {
  id: number;
  galpao: Galpao;
  tipo: TipoDivergencia;
  rua: number;
  predio: number;
  nivel: number;
  apto: number;
  pickingId: number | null;
  planilhaCodigo: string | null;
  planilhaDescricao: string | null;
  wms: ProdutoWmsDiv[];
  situacao: SituacaoDivergencia;
  criadoEm: string;
  vistoEm: string;
  decididoEm: string | null;
  decididoPor: string | null;
  wmsEscolhido: string | null;
  /** 'criado_wms': o endereço foi criado no WMS pelo botão "Criar no WMS". */
  acao: string | null;
}

export interface Comparacao {
  id: number;
  galpao: Galpao;
  em: string;
  por: string | null;
  resumo: { abertas: number; aguardandoWms: number; resolvidas: number; porTipo: Partial<Record<TipoDivergencia, number>>; wmsLidoEm: string };
}

/** O que "WMS certo" faz no Picking, para o texto do botão. */
export const EFEITO_WMS: Record<TipoDivergencia, string> = {
  produto_diferente: 'troca o código do Picking pelo do WMS',
  disponivel_ocupado: 'grava no Picking o produto do WMS',
  sem_saldo: 'deixa a posição do Picking disponível',
  nao_existe: 'apaga a posição do Picking',
  so_wms: 'cria a posição no Picking com o produto do WMS',
};
