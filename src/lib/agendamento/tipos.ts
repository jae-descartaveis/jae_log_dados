/**
 * Tipos do sistema de Agendamento (recebimento de cargas de fornecedores).
 * Campos levantados das telas do sistema atual (RM Business Solutions, 25/11/2026).
 * A origem de cada dado (SIG2000, digitação, cálculo) entra no próximo passo.
 */

/** Situação do agendamento. */
export type EstadoAgendamento = 'agendado' | 'recebido' | 'cancelado' | 'nao_compareceu';

/** Situação da carga no pátio. */
export type EstadoCarga = 'aguardando' | 'em_descarga' | 'recebida';

/** Quem pediu o agendamento e por qual canal (no sistema atual: "zap/fornec", "zap/jae"). */
export type Solicitante = 'fornecedor' | 'jae';
export type Canal = 'whatsapp' | 'email' | 'telefone';

/** Baixa do agendamento: dados lançados quando a carga chega (tela Recebimento do sistema atual). */
export interface Recebimento {
  data: string; // AAAA-MM-DD
  tipoRecebimento: string;
  conferente: string;
  placa: string;
  horaEntrada: string; // HH:MM
  horaInicioDescarga: string;
  horaFimDescarga: string;
  pallets: number | null;
  nfeValorTotal: number | null;
}

export interface Agendamento {
  id: number;
  senha: string; // código de 5 dígitos entregue ao fornecedor
  dataAgenda: string; // AAAA-MM-DD, dia em que a carga deve chegar
  dataContato: string; // AAAA-MM-DD, dia em que o agendamento foi pedido
  fornecedor: string;
  comprador: string;
  ordemCompra: string;
  tipoProduto: string;
  tipoVeiculo: string;
  tipoCarga: string;
  local: string;
  quantidade: number; // volumes
  pesoKg: number;
  previsaoMin: number | null; // previsão de tempo de recebimento
  nfNumero: string | null;
  nfValor: number | null;
  xml: boolean; // XML da NF recebido
  solicitante: Solicitante;
  canal: Canal;
  estado: EstadoAgendamento;
  estadoCarga: EstadoCarga;
  recebimento: Recebimento | null;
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
