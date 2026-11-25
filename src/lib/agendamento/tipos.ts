/**
 * Tipos do sistema de Agendamento (recebimento de cargas de fornecedores).
 * Campos levantados das telas do sistema atual (RM Business Solutions, 25/11/2026).
 * A origem de cada dado (SIG2000, digitação, cálculo) entra no próximo passo.
 */

/**
 * Situação do agendamento. A baixa (recebimento) é lançada no DIA SEGUINTE ao da entrega.
 * Agendado com data já passada e sem baixa = "sem baixa" (calculado, ver semBaixa em regras.ts):
 * se a carga não chegou, o agendamento é reagendado (nova data, a anterior fica em `reagendamentos`).
 */
export type EstadoAgendamento = 'agendado' | 'recebido' | 'cancelado';

/** Situação da carga no pátio. */
export type EstadoCarga = 'aguardando' | 'em_descarga' | 'recebida';

/** Quem pediu o agendamento e por qual canal (no sistema atual: "zap/fornec", "zap/jae"). */
export type Solicitante = 'fornecedor' | 'jae';
export type Canal = 'whatsapp' | 'email' | 'telefone';

/** Baixa do agendamento: dados lançados quando a carga chega (tela Recebimento do sistema atual). */
export interface Recebimento {
  data: string; // AAAA-MM-DD
  tipoCarga: string; // vem do agendamento, pode ser corrigido na chegada
  local: string; // idem
  tipoRecebimento: string;
  conferente: string;
  placa: string;
  horaEntrada: string; // HH:MM
  horaInicioDescarga: string;
  horaFimDescarga: string;
  pallets: number | null;
  nfeValorTotal: number | null;
}

/**
 * Uma nota fiscal do agendamento. Um carro pode trazer várias notas do mesmo fornecedor
 * (ex.: 3 NFs, uma por produto). Cada nota é uma LINHA no Agendamento diário e na contagem
 * "notas agendadas" (informado em 25/11/2026).
 */
export interface Nota {
  ordemCompra: string;
  nfNumero: string | null; // pode ainda não ter NF no momento do agendamento
  nfValor: number | null;
  tipoProduto: string;
  quantidade: number; // volumes
  pesoKg: number;
  xml: boolean; // XML da NF recebido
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
  solicitante: Solicitante;
  canal: Canal;
  estado: EstadoAgendamento;
  estadoCarga: EstadoCarga;
  recebimento: Recebimento | null;
  /** Datas anteriores, a cada reagendamento (a mais antiga primeiro). */
  reagendamentos: string[];
}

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
}

/** Janela de recebimento (Parâmetros → Tempo carregamento). */
export interface JanelaRecebimento {
  horarioInicial: string;
  horarioFinal: string;
  almocoMin: number;
  margemSegurancaMin: number;
  boxes: number;
  tempoPorBoxMin: number;
}
