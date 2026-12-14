import type { CampoObrigatorio } from './obrigatorios';
/**
 * Tipos do sistema de Agendamento (recebimento de cargas de fornecedores).
 * Campos levantados das telas do sistema atual (RM Business Solutions, 25/11/2026).
 * Ficaram de fora, por decisão de 25/11/2026: valor da nota no agendamento; pallets e placa no recebimento.
 * Tudo é digitado no próprio sistema: a busca de dados da OC no SIG2000 foi cancelada (26/11/2026).
 * Início e fim da contagem vão passar a vir do WMS (a definir).
 */

/**
 * Situação do agendamento. A baixa (recebimento) é lançada no DIA SEGUINTE ao da entrega.
 * Agendado com data já passada e sem baixa = "sem baixa" (calculado, ver semBaixa em regras.ts).
 * Na baixa a carga é marcada como entregue (recebido) ou não entregue (26/11/2026). A não entregue é
 * reagendada (volta a agendado com nova data, a anterior fica em `reagendamentos`) ou cancelada; sem
 * nenhum dos dois, fica como não entregue.
 */
export type EstadoAgendamento = 'agendado' | 'recebido' | 'nao_entregue' | 'cancelado';

/** Situação da carga no pátio. */
export type EstadoCarga = 'aguardando' | 'em_descarga' | 'recebida';


/** Baixa do agendamento: dados lançados quando a carga chega (tela Recebimento do sistema atual). */
export interface Recebimento {
  data: string; // AAAA-MM-DD
  tipoCarga: string; // vem do agendamento, pode ser corrigido na chegada
  local: string; // idem
  tipoRecebimento: string;
  conferente: string;
  // Os 5 horários da baixa (26/11/2026), HH:MM ou vazio. Início e fim da contagem virão do WMS.
  horaChegada: string;
  horaEntradaDescarga: string;
  horaInicioContagem: string;
  horaFimContagem: string;
  horaSaida: string;
  nfeValorTotal: number | null;
  /** Quando a baixa foi lançada pelo formulário (26/11/2026). null = carga marcada como recebida, baixa ainda pendente. */
  baixaEm: string | null;
}

/**
 * Uma nota fiscal do agendamento. Um carro pode trazer várias notas do mesmo fornecedor
 * (ex.: 3 NFs, uma por produto). Cada nota é uma LINHA no Agendamento diário e na contagem
 * "notas agendadas" (informado em 25/11/2026).
 */
export interface Nota {
  ordemCompra: string;
  nfNumero: string | null; // pode ainda não ter NF no momento do agendamento
  tipoProduto: string;
  quantidade: number; // volumes
  pesoKg: number;
  xml: boolean; // XML da NF recebido
  /** Tempo para descarregar esta nota (min), 26/11/2026. Com várias notas, a previsão do agendamento é a soma. */
  previsaoMin?: number | null;
  /** Contagem desta NF, vinda do WMS (26/11/2026): primeiro e último produto lançados. Vazio = sem dado. */
  horaInicioContagem?: string;
  horaFimContagem?: string;
  /** Fim que o WMS informou, quando o sistema corrigiu pelo acompanhamento (vazio = igual ao fim). */
  horaFimWms?: string;
  /** Baixa por nota (30/11/2026, migração 0028): valor da NF-e e quem conferiu. undefined = manter o do banco. */
  valorNfe?: number | null;
  conferente?: string;
}

/** Agendamento = uma entrega (um carro) de um fornecedor, com uma ou mais notas. */
export interface Agendamento {
  id: number;
  senha: string; // código de 5 dígitos entregue ao fornecedor
  dataAgenda: string; // AAAA-MM-DD, dia em que a carga deve chegar
  dataContato: string; // AAAA-MM-DD, dia em que o agendamento foi pedido
  fornecedor: string;
  comprador: string;
  tipoVeiculo: string;
  tipoCarga: string;
  local: string;
  previsaoMin: number | null; // previsão de tempo de recebimento
  notas: Nota[]; // pelo menos uma
  /**
   * Quem solicitou (lista em Parâmetros, decisão de 25/11/2026): Whatsapp, Whatsapp Fornecedor, Whatsapp JAE,
   * Whatsapp Transportadora, Fora de Agendamento, Coleta, nome de comprador ou Vazio. Um nome novo digitado
   * no formulário entra na lista automaticamente.
   */
  solicitante: string;
  /** Texto original do campo "solicita" no sistema antigo (só nos importados). */
  solicitaOriginal?: string | null;
  estado: EstadoAgendamento;
  estadoCarga: EstadoCarga;
  recebimento: Recebimento | null;
  /** Datas anteriores, a cada reagendamento (a mais antiga primeiro). */
  reagendamentos: string[];
  /**
   * Fora de todos os indicadores (decisão de 25/11/2026). Ex.: importados do sistema antigo sem baixa lançada,
   * considerados recebidos mas sem dados de chegada.
   */
  foraIndicadores?: boolean;
  /** Observação da situação: motivo do cancelamento ou, nos importados sem baixa, por que contam como recebidos. */
  motivoCancelamento?: string | null;
  /**
   * Parte de um agendamento separado (03/12/2026, migração 0031): id do agendamento original. As notas que
   * vieram em outro caminhão (ou não vieram) viram uma parte com horários e baixa próprios; a senha é a mesma.
   */
  parteDe?: number | null;
}

/** Listas guardadas em ag_cadastros (todas menos conferentes, que têm tabela própria). */
export type CampoCadastro = Exclude<keyof Cadastros, 'conferentes'>;

/** Listas de opção (cadastros da tela Parâmetros). */
export interface Cadastros {
  tiposVeiculo: string[];
  tiposProduto: string[];
  tiposCarga: string[];
  locais: string[];
  compradores: string[];
  conferentes: string[];
  tiposRecebimento: string[];
  fornecedores: string[];
  solicitantes: string[];
}

/** Janela de recebimento (Parâmetros → Tempo carregamento). */
export interface JanelaRecebimento {
  horarioInicial: string;
  horarioFinal: string;
  almocoMin: number;
  margemSegurancaMin: number;
  boxes: number;
  tempoPorBoxMin: number;
  /** Campos do Novo agendamento marcados como obrigatórios nos Parâmetros (0066). O resto é opcional. */
  obrigatorios: CampoObrigatorio[];
}

/** Conferente da equipe (Parâmetros), com o usuário dele no WMS para a alocação automática (26/11/2026). */
export interface Conferente {
  nome: string;
  usuarioWms: string;
  ativo: boolean;
  /** Equipe padrão: aparece sempre na equipe do dia. Os demais são extras, adicionados no dia (migração 0026). */
  padrao: boolean;
  /** Horário de almoço 'HH:MM' (vazio = sem horário): nele aparece como Ocupado · Almoçando. */
  almocoInicio: string;
  almocoFim: string;
}

/**
 * Situação de um conferente no dia (Recebimento → Equipe). Livre = sem linha no banco.
 * conferindo: alocado (à mão ou pelo WMS); ocupado: outra demanda, só muda à mão; faltou: ausente no dia.
 */
export type StatusEquipe = 'livre' | 'conferindo' | 'ocupado' | 'faltou';

export interface LinhaEquipe {
  conferente: string;
  status: StatusEquipe;
  agendamentoId: number | null;
  fornecedor: string;
  nf: string;
  origem: 'manual' | 'wms';
  /** Quando a situação mudou pela última vez (ISO); null = livre desde o início do dia. */
  atualizadoEm: string | null;
  /** Da equipe padrão? */
  padrao: boolean;
  /** Está na equipe do dia: padrão, ou extra adicionado (ou que o WMS mostrou conferindo). */
  naEquipe: boolean;
  almocoInicio: string;
  almocoFim: string;
}
