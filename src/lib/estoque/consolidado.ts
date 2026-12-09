/**
 * Estoque consolidado (09/12/2026): a junção do SIG2000 (cadastro, saldo do AMC, vendas) com o WMS Nexus (saldo por
 * endereço) e o Picking do sistema. Usado pelas telas Aéreo, Alerta de saldo e Consulta. Só tipos e regras aqui (sem
 * banco); a leitura fica em consolidadoBanco.ts.
 *
 * Regras (docs/estoque/TELAS.md):
 *  - Picking: endereços da planilha (est_picking, a tela Picking) e saldo do SIG2000. O WMS não entra no picking
 *    (decisão do usuário, 09/12/2026: "não quero saber de saldo e endereço do WMS" no picking).
 *  - Aéreo (pulmão) = endereços do WMS do nível 1 para cima (a única fonte do pulmão).
 *  - Média diária: como no Compras, vendas dos 3 meses fechados + mês atual até ontem ÷ dias úteis do mesmo período.
 *  - Curva ABC do código pelo valor vendido nos 7 meses (A até 80% do total, B até 95%, C o resto), como no Compras.
 *  - Capacidade de referência do picking = a definida no produto (est_capacidade_picking) ou, sem ela, média diária ×
 *    dias da curva (est_parametros; padrão da aba Apoio da planilha do GP 85: A 5, B 12, C 20). As colunas
 *    CAP./MAX/MÍNIMO PICKING da planilha estão vazias.
 *  - Alerta do picking: saldo do produto no SIG abaixo das faixas dos parâmetros (padrão 75% e 50%) da capacidade.
 *  - Alerta do aéreo: dias de estoque do pulmão (saldo no aéreo ÷ média diária) nas faixas do Compras.
 */
import { COR_POSICAO } from '../compras/tipos';
import type { Galpao } from './picking';

export type Curva = 'A' | 'B' | 'C';
/** Parâmetros do alerta do picking (tabela est_parametros, migração 0048; tela Alerta de saldo → Parâmetros). */
export interface ParametrosPicking {
  /** Dias de estoque no picking por curva: capacidade de referência = média diária × dias. */
  dias: Record<Curva, number>;
  /** Alerta quando o saldo fica abaixo destes percentuais da capacidade (alerta > crítica). */
  faixaAlerta: number;
  faixaCritica: number;
  atualizadoEm: string | null;
  usuarioNome: string;
}
/** Valores iniciais (aba Apoio da planilha do GP 85 e as faixas pedidas pelo setor); valem enquanto a 0048 não roda. */
export const PARAMETROS_PADRAO: ParametrosPicking = { dias: { A: 5, B: 12, C: 20 }, faixaAlerta: 75, faixaCritica: 50, atualizadoEm: null, usuarioNome: '' };

/** Capacidade do picking definida à mão para um produto (tabela est_capacidade_picking). */
export interface CapacidadeProduto {
  codigo: string;
  descricao: string;
  capacidade: number;
  atualizadoEm: string;
  usuarioNome: string;
}

/** Confere os parâmetros vindos da tela. Devolve a mensagem de erro ou ''. */
export function erroParametros(p: Pick<ParametrosPicking, 'dias' | 'faixaAlerta' | 'faixaCritica'>): string {
  for (const k of ['A', 'B', 'C'] as const) if (!(Number.isFinite(p.dias[k]) && p.dias[k] > 0 && p.dias[k] <= 365)) return `Dias da curva ${k}: informe um número maior que 0 e até 365.`;
  if (!(p.faixaAlerta > 0 && p.faixaAlerta <= 100) || !(p.faixaCritica > 0 && p.faixaCritica <= 100)) return 'As faixas são percentuais de 1 a 100.';
  if (p.faixaCritica >= p.faixaAlerta) return 'A faixa crítica precisa ser menor que a faixa de alerta.';
  return '';
}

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

/** Um produto na Consulta: SIG (saldo), planilha (picking) e WMS (aéreo), em uma linha. */
export interface ItemConsulta {
  codigo: string;
  descricao: string;
  unidade: string | null;
  /** Saldo físico no AMC (SIG2000, última coleta); null = sem dado. */
  estoqueSig: number | null;
  /** Saldo no aéreo do WMS (nível 1+), somando os três galpões. */
  wmsAereo: number;
  /** Endereços de picking da planilha (galpão e endereço 01-05-00-01). */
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
 * Alerta de reposição do picking, um por produto. Endereços da planilha (est_picking) e saldo do SIG2000 (o SIG não
 * separa galpão: um produto com picking em dois galpões é um alerta só, com os dois endereços).
 */
export interface AlertaPicking {
  galpoes: Galpao[];
  /** Endereços de picking da planilha ("GP 85 · 01-05-00-01"). */
  enderecos: string[];
  codigo: string;
  descricao: string;
  um: string;
  /** Saldo do SIG (AMC, última coleta). */
  saldoPicking: number;
  capacidade: number;
  percentual: number;
  /** critica = abaixo da faixa crítica (padrão 50%); alerta = abaixo da faixa de alerta (padrão 75%). */
  faixa: 'critica' | 'alerta';
  /** produto = capacidade definida à mão; curva = média diária × dias da curva. */
  capacidadeFonte: 'produto' | 'curva';
  curva: Curva;
  media: number;
  /** De onde repor: saldo no aéreo (WMS) e os endereços ("GP 85 · 02-18-01-02", os 3 de maior saldo). */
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
  /** Capacidade do picking: a definida no produto e a calculada pela curva (média diária × dias da curva). */
  capacidade: { definida: number | null; definidaPor: string; definidaEm: string | null; porCurva: number; diasCurva: number };
  pendentes: { pedido: number; previsao: string | null; saldo: number }[];
  /** Endereços de picking da planilha. */
  picking: { galpao: Galpao; endereco: string }[];
  /** Endereços do aéreo no WMS (nível 1+). */
  aereo: EnderecoWms[];
  lidoEm: Record<string, string>;
}

const dois = (n: number) => String(n).padStart(2, '0');
export const fmtEnd = (x: { rua: number; predio: number; nivel: number; apto: number }) => `${dois(x.rua)}-${dois(x.predio)}-${dois(x.nivel)}-${dois(x.apto)}`;
export const fmtDias = (d: number | null) => (d === null ? '—' : d >= 999 ? '999+' : d.toLocaleString('pt-BR', { maximumFractionDigits: d < 10 ? 1 : 0 }));
export const fmtMedia = (m: number) => (m <= 0 ? '—' : m.toLocaleString('pt-BR', { maximumFractionDigits: m < 10 ? 2 : 0 }));
