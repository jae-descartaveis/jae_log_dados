import type { Vale } from './vales';
import type { OcorrenciaDoPeriodo } from './ocorrencias';
import type { SaidaNF } from './reentregas';
import type { Colaborador } from '@/lib/monitoramento/regras/vinculo';
import type { Semaforo } from '@/lib/monitoramento/regras/indicadores';
import type { DadosTransportadoras } from './transportadoras';

export interface Entrega {
  data: string; // AAAA-MM-DD
  semana: string; // AAAA-Www (ISO)
  mes: string; // AAAA-MM
  idCarga: string;
  veiculo: string;
  motorista: string;
  ajudante: string;
  ajudante2: string;
  /** Transportadora associada (texto entre parênteses no nome; REGRAS §8, decisão 4). */
  transportadoras: { motorista: string | null; ajudante: string | null; ajudante2: string | null };
  rota: string;
  pedidos: number;
  realizadas: number;
  cancelamento: number;
  reentrega: number;
  pendentes: number;
  /** Vales que saíram junto (mesma placa no dia) e realizados: entram na pontualidade & entrega (regra 55). */
  vales?: number;
  valesRealizados?: number;
  retornos: number;
  /** Pontualidade & Entrega UNIFICADA: (realizadas + vales realizados) / (pedidos + vales). */
  eficiencia: number | null;
  semaforo: Semaforo | null;
  recebidoPor: string;
  status: string;
}

export interface Devolucao {
  data: string;
  semana: string;
  mes: string;
  nf: string;
  valor: number;
  cliente: string;
  rota: string;
  ajudantes: string;
  motorista: string;
  veiculo: string;
  conferente: string;
  motivo: string;
  setor: string;
  rca: string;
  observacao: string;
  tratativa: 'CANCELAR' | 'REENTREGA' | null;
}

export interface Aviso {
  aba: string;
  linha: number; // linha na planilha (1 = primeira); 0 = aviso geral
  tipo: 'rejeitada' | 'data_corrigida' | 'fechamento' | 'percentual' | 'motivo_fora_catalogo' | 'duplicada' | 'permissao' | 'informativo';
  mensagem: string;
}

export interface DataDisponivel {
  data: string;
  operacoes: number;
  devolucoes: number;
}

/**
 * Vale do período com o ciclo pelo CÓDIGO (regra 55): o mesmo vale reaparece em outras abas quando não teve
 * retorno ou não foi realizado. Cada aparição é uma ida.
 */
export type ValeDoPeriodo = Vale & {
  idCarga: string | null;
  /** Próximo dia em que o mesmo código aparece (vale reprogramado). */
  proxima?: string;
  /** Nº desta ida (1 = primeira vez que o código aparece). */
  ida: number;
  /** Desfecho do código: SIM se foi realizado nesta ida ou depois; senão, o status da última ida. */
  desfecho: 'SIM' | 'NÃO' | null;
};

/** Valores de uma operação (romaneio) para a aba Financeiro (regra 51). */
export interface FinOperacao {
  data: string;
  idCarga: string;
  /** Linhas de pedido no romaneio do Fusion. */
  pedidosFusion: number;
  /** Soma do valor das NFs no romaneio. */
  valorRomaneio: number;
  /** Parte do valor do romaneio cujas NFs voltaram no mesmo dia. */
  valorDevolvido: number;
  nfsDevolvidas: number;
  /** "CUSTO / FRETE" do Fusion (null = romaneio sem custo na página). */
  frete: number | null;
}

/** Entradas de uma operação por forma de pagamento ("Tipo Pgto." do Fusion; null = ainda não lido). */
export interface FinPagamento {
  data: string;
  idCarga: string;
  tipo: string | null;
  valor: number;
  pedidos: number;
}

/** Lançamento da planilha de custos diária (pedágio etc.); custo real = utilizado. */
export interface CustoEquipe {
  data: string;
  pessoa: string;
  tipo: string;
  valor: number | null;
  utilizado: number | null;
  /** Operação do dia (null = sem rota definida). */
  idCarga: string | null;
  ligacao: string;
}

/** Dados de UM período (otimização, item 51). `periodo` = '' quer dizer todo o histórico. */
export interface BaseDados {
  periodo: { visao: 'dia' | 'semana' | 'mes'; periodo: string };
  /** Todas as datas com dados no banco (leve: só contagens), para seletores e faixa de informações. */
  datas: DataDisponivel[];
  /** Última importação gravada no banco (null se o banco estiver vazio). */
  ultimaImportacao: { arquivo: string; em: string; origem: string } | null;
  /** Operações e devoluções SÓ do período carregado. */
  entregas: Entrega[];
  devolucoes: Devolucao[];
  /** Devoluções do período + histórico completo das mesmas NFs (ciclo de cada NF). */
  devolucoesCiclo: Devolucao[];
  /** Saídas (romaneios do Fusion) das NFs devolvidas do período: re-entrega confirmada e ligação pela NF. */
  saidasNF: SaidaNF[];
  /** Último dia com a base de devoluções no banco ("entregue" só vale até esse dia). */
  ultimaDataDevolucoes: string;
  /** Vales do período (itens 47 e 54), com a operação ligada pela placa (null = sem operação). */
  vales: ValeDoPeriodo[];
  /** Ocorrências do SAC (aba Qualidade) cujo romaneio do Fusion cai no período (sem romaneio: pela data). */
  ocorrencias: OcorrenciaDoPeriodo[];
  /** Aba Financeiro: valores por operação e custos da equipe do período. */
  financeiro: { operacoes: FinOperacao[]; custosEquipe: CustoEquipe[]; pagamentos: FinPagamento[] };
  /** Aba Transportadoras e custo por transportadora no Financeiro (calculado pela tabela, migração 0053). */
  transportadoras: DadosTransportadoras;
  /** Catálogo de motivos (aba MOTIVOS RETORNOS). */
  motivos: MotivoCatalogo[];
  /** Cadastro de vínculo (próprio × externo). Vazio até a informação chegar. */
  colaboradores: Colaborador[];
  avisos: Aviso[];
}

export interface MotivoCatalogo {
  codigo: number | null;
  descricao: string;
  setor: string;
}
