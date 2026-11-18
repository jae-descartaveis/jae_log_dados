import type { SaidaNF } from './reentregas';
import type { Colaborador } from '@/lib/regras/vinculo';
import type { Semaforo } from '@/lib/regras/indicadores';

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
  retornos: number;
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
