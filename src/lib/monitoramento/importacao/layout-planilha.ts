/**
 * Layout esperado da planilha "Dashboard de Entregas JAE".
 * Cabeçalhos são procurados por apelidos (sem acento, maiúsculas), então pequenas
 * variações de nome não quebram a importação. Ver docs/monitoramento/REGRAS_DE_NEGOCIO.md §2.
 */

export const ABAS = {
  entregas: ['BASE_DIARIA', 'BASE DIARIA'],
  devolucoes: ['BASE DEV-REENT', 'BASE DEV', 'DEV-REENT'],
  motivos: ['MOTIVOS RETORNOS', 'MOTIVOS'],
} as const;

/** Abas ignoradas: só fórmulas/visual, recalculadas pelo sistema. */
export const ABAS_IGNORADAS = ['DASHBOARD', 'DASHBOARD DEVOLUCAO', 'COMO_ATUALIZAR'];

export const COLUNAS_ENTREGAS = {
  veiculo: ['VEICULO', 'PLACA'],
  motorista: ['MOTORISTA'],
  ajudante: ['AJUDANTE', 'AJUDANTE 1', 'COLUNA 3'], // "Coluna 3" é o ajudante na planilha ENTREGAS (uma aba por dia)
  ajudante2: ['AJUDANTE 2'],
  rota: ['ROTA'],
  id_carga: ['ID'],
  pedidos: ['PEDIDOS'],
  realizadas: ['REALIZADAS'],
  cancelamento: ['CANCELAMENTO', 'CANCELAMENTOS'],
  reentrega: ['REENTREGA', 'REENTREGAS'],
  percentual: ['%'], // só conferência
  pendentes: ['PENDENTES'],
  recebido_por: ['RECEBIDO'],
  status: ['STATUS'],
  data: ['DATA'],
  semaforo: ['SEMAFORO'], // só conferência
} as const;

export const COLUNAS_DEVOLUCOES = {
  data: ['DATA'],
  nf: ['NF'],
  valor_nf: ['VALOR NF', 'VALOR'],
  cliente: ['CLIENTE'],
  rota: ['ROTA'],
  ajudantes: ['AJUDANTES', 'AJUDANTE'],
  motorista: ['MOTORISTA'],
  veiculo: ['VEICULO'],
  conferente: ['CONFERENTE'],
  motivo_id: ['ID'],
  motivo: ['MOTIVO DA DEVOLUCAO', 'MOTIVO'],
  setor: ['SETOR RESPONSAVEL', 'SETOR'],
  rca: ['RCA'],
  observacao: ['OBSERVACAO', 'OBS'],
  tratativa: ['TRATATIVA'],
  // coluna SEMÁFORO desta aba está quebrada (#REF!) na planilha atual — ignorada
} as const;

export const COLUNAS_MOTIVOS = {
  id: ['ID'],
  motivo: ['MOTIVOS DE ORDEM', 'MOTIVO'],
  setor: ['SETOR RESPONSAVEL', 'SETOR'],
} as const;

/** Colunas que precisam existir para a aba ser aceita. */
export const OBRIGATORIAS = {
  entregas: ['veiculo', 'rota', 'pedidos', 'realizadas', 'data'],
  devolucoes: ['data', 'nf', 'motivo', 'tratativa'],
  motivos: ['motivo', 'setor'],
  // Planilha ENTREGAS (uma aba por dia): sem coluna de data e, em 2026, sem placa/motorista preenchidos.
  escalaPorDia: ['rota', 'id_carga', 'pedidos', 'realizadas'],
} as const;
