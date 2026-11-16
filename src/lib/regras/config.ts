/**
 * Parâmetros de negócio centralizados.
 * Qualquer mudança de meta/limite deve ser feita AQUI (ou, no futuro, na tabela `parametros`).
 * Ver docs/REGRAS_DE_NEGOCIO.md §3.
 */

/** Semáforo por OPERAÇÃO (linha da BASE_DIARIA: um veículo/rota/dia).
 *  Origem: fórmula da coluna SEMÁFORO da BASE_DIARIA + aba COMO_ATUALIZAR. */
export const SEMAFORO_OPERACAO = {
  verde: 0.95, // >= 95%
  amarelo: 0.85, // >= 85% e < 95%
  // abaixo de 85% => VERMELHO
} as const;

/** Faixas da EFICIÊNCIA GERAL do dia/período (KPI do topo do dashboard).
 *  Origem: quadro "PARÂMETRO" da aba DASHBOARD. */
export const SEMAFORO_GERAL = {
  verde: 0.98, // >= 98% (meta JAE)
  amarelo: 0.95, // 95% a 97,99%
  // abaixo de 95% => VERMELHO
} as const;

/** Meta de eficiência usada em alertas e no selo "Meta atingida". */
export const META_EFICIENCIA = SEMAFORO_GERAL.verde;

/** Rotas/ajudantes com eficiência abaixo disso entram na lista de atenção. */
export const LIMITE_ATENCAO = 0.95;

/** Tolerância ao comparar a coluna "%" da planilha com o valor recalculado. */
export const TOLERANCIA_PERCENTUAL = 0.005;
