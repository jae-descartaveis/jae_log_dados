/**
 * Estoque consolidado (09/12/2026): a junção do SIG2000 (cadastro, saldo do AMC, vendas) com o WMS Nexus (saldo por
 * endereço) e o Picking do sistema. Usado pelas telas Aéreo, Alerta de saldo e Consulta. Só tipos e regras aqui (sem
 * banco); a leitura fica em consolidadoBanco.ts.
 *
 * Regras (docs/estoque/TELAS.md):
 *  - Aéreo (pulmão) = endereços do WMS do nível 1 para cima. Picking = nível 0 (a aba PICKING das planilhas só tem nível 0).
 *  - Média diária: como no Compras, vendas dos 3 meses fechados + mês atual até ontem ÷ dias úteis do mesmo período.
 *  - Curva ABC do código pelo valor vendido nos 7 meses (A até 80% do total, B até 95%, C o resto), como no Compras.
 *  - Capacidade de referência do picking = média diária × dias da curva, da aba Apoio da planilha do GP 85
 *    ("Classificação ABC / DD.Estoque": A 5, B 12, C 20). As colunas CAP./MAX/MÍNIMO PICKING da planilha estão vazias.
 *  - Alerta do picking: saldo do produto no nível 0 do galpão (WMS) abaixo de 75% ou de 50% da capacidade de referência.
 *  - Alerta do aéreo: dias de estoque do pulmão (saldo no aéreo ÷ média diária) nas faixas do Compras.
 */
import { COR_POSICAO } from '../compras/tipos';
import type { Galpao } from './picking';

export type Curva = 'A' | 'B' | 'C';
/** Dias de estoque no picking por curva (aba Apoio da planilha do GP 85). */
export const DIAS_PICKING: Record<Curva, number> = { A: 5, B: 12, C: 20 };
/** Faixas do alerta do picking (percentual da capacidade de referência). */
export const FAIXAS_PICKING = [50, 75] as const;

/** Faixas de dias de estoque, iguais às do Compras (lib/compras/calculo.ts). SEM GIRO = sem venda no período. */
export const CATEGORIAS = ['RUPTURA', 'CRÍTICO', 'ATENÇÃO', 'ESTOQUE OK', 'EXCESSO', 'SEM GIRO'] as const;
export type Categoria = (typeof CATEGORIAS)[number];
export const COR_CATEGORIA: Record<Categoria, string> = {
  RUPTURA: COR_POSICAO.RUPTURA,
  CRÍTICO: COR_POSICAO.CRÍTICO,
  ATENÇÃO: COR_POSICAO.ATENÇÃO,
  'ESTOQUE OK': COR_POSICAO['ESTOQUE OK'],
  EXCESSO: COR_POSICAO.EXCESSO,
  'SEM GIRO': COR_POSICAO.NOVO,
};
export function categoriaPorDias(saldo: number, media: number): Categoria {
  if (saldo <= 0) return 'RUPTURA';
  if (media <= 0) return 'SEM GIRO';
  const d = saldo / media;
  return d < 1 ? 'RUPTURA' : d < 10 ? 'CRÍTICO' : d < 40 ? 'ATENÇÃO' : d < 65 ? 'ESTOQUE OK' : 'EXCESSO';
}

/** Endereço com o saldo do WMS (uma linha por produto no endereço). */
export interface EnderecoWms {
  galpao: Galpao;
  rua: number;
  predio: number;
  nivel: number;
  apto: number;
  codigo: string;
  saldo: number;
  empenho: number;
  um: string;
}

/** Um produto na Consulta: o que o SIG e o WMS sabem dele, em uma linha. */
export interface ItemConsulta {
  codigo: string;
  descricao: string;
  unidade: string | null;
  /** Saldo físico no AMC (SIG2000, última coleta); null = sem dado. */
  estoqueSig: number | null;
  /** Soma do WMS nos três galpões, separada em picking (nível 0) e aéreo (nível 1+). */
  wmsPicking: number;
  wmsAereo: number;
  /** Endereços de picking do sistema (galpão e endereço 01-05-00-01). */
  picking: string[];
  /** Quantos endereços de aéreo o produto ocupa no WMS. */
  aereoEnderecos: number;
  media: number;
  curva: Curva;
  /** Dias de estoque pelo saldo do SIG (null = sem venda). */
  dias: number | null;
  categoria: Categoria;
}

/**
 * Alerta de reposição do picking, um por produto e galpão. O saldo é o do WMS no nível 0 do galpão (todos os endereços
 * de chão do produto), porque o endereço de picking do WMS nem sempre é o do sistema (09/12/2026: em 218 de 285
 * produtos sem saldo no endereço do sistema, o WMS tinha o produto em outro endereço de chão).
 */
export interface AlertaPicking {
  galpao: Galpao;
  /** Endereços de picking do sistema (01-05-00-01). */
  enderecos: string[];
  /** Endereços de chão do WMS com saldo que não são os do sistema (ver Divergências). */
  enderecosWmsFora: string[];
  codigo: string;
  descricao: string;
  um: string;
  saldoPicking: number;
  capacidade: number;
  percentual: number;
  faixa: 50 | 75;
  curva: Curva;
  media: number;
  /** De onde repor: saldo no aéreo do mesmo galpão e os endereços (os 3 de maior saldo). */
  saldoAereo: number;
  enderecosAereo: string[];
}

/** Alerta do aéreo (um por produto e galpão com saldo no pulmão). */
export interface AlertaAereo {
  galpao: Galpao;
  codigo: string;
  descricao: string;
  um: string;
  saldoAereo: number;
  enderecos: number;
  media: number;
  dias: number | null;
  categoria: Categoria;
  estoqueSig: number | null;
}

/** Endereço do aéreo (WMS, nível 1 para cima); código null = endereço vazio na última leitura. */
export interface PosicaoAereo {
  rua: number;
  predio: number;
  nivel: number;
  apto: number;
  codigo: string | null;
  descricao: string;
  um: string;
  saldo: number;
  empenho: number;
  estoqueSig: number | null;
  /** Dias de estoque do saldo deste endereço (saldo ÷ média diária). */
  dias: number | null;
}

/** Detalhe do produto na Consulta. */
export interface DetalheProduto {
  codigo: string;
  sig: {
    fonte: 'sig' | 'banco';
    aviso: string;
    descricao: string;
    unidade: string | null;
    estoque: number | null;
    grupo: number | null;
    subgrupo: number | null;
    status: string | null;
    tipo: string | null;
    custoAquisicao: number | null;
    precoUnitario: number | null;
    cadastradoEm: string | null;
    ultimaEntrada: string | null;
    ultimaEntradaQtd: number | null;
    ultimaVenda: string | null;
  } | null;
  cadastro: { comprador: string | null; familia: string | null; fornecedor: string | null; observacao: string | null; grupoCompras: number | null } | null;
  giro: { media: number; curva: Curva; dias: number | null; categoria: Categoria; vendas: { mes: string; quantidade: number }[] };
  pendentes: { pedido: number; previsao: string | null; saldo: number }[];
  picking: { galpao: Galpao; endereco: string; saldoWms: number }[];
  wms: EnderecoWms[];
  lidoEm: Record<string, string>;
}

const dois = (n: number) => String(n).padStart(2, '0');
export const fmtEnd = (x: { rua: number; predio: number; nivel: number; apto: number }) => `${dois(x.rua)}-${dois(x.predio)}-${dois(x.nivel)}-${dois(x.apto)}`;
export const fmtDias = (d: number | null) => (d === null ? '—' : d >= 999 ? '999+' : d.toLocaleString('pt-BR', { maximumFractionDigits: d < 10 ? 1 : 0 }));
export const fmtMedia = (m: number) => (m <= 0 ? '—' : m.toLocaleString('pt-BR', { maximumFractionDigits: m < 10 ? 2 : 0 }));
