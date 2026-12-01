/**
 * Parâmetros de negócio centralizados.
 * Qualquer mudança de meta/limite deve ser feita AQUI (ou, no futuro, na tabela `parametros`).
 *
 * REGRA DO PROJETO: em conflito de padrões, vale o PARÂMETRO definido no Excel.
 * Ver docs/monitoramento/REGRAS_DE_NEGOCIO.md §0 e §3.
 */

/** Semáforo de pontualidade & entrega: régua única para operação, dia, rota, ajudante e período.
 *  Origem: quadro "PARÂMETRO" da aba DASHBOARD da planilha. */
export const SEMAFORO = {
  verde: 0.98, // >= 98% (meta JAE)
  amarelo: 0.95, // 95% a 97,99%
  // abaixo de 95% => VERMELHO
} as const;

/** Meta de pontualidade & entrega usada em alertas e no selo "Meta atingida". */
export const META_EFICIENCIA = SEMAFORO.verde;

/** Rotas/ajudantes com pontualidade & entrega abaixo disso entram na lista de atenção (= início do vermelho). */
export const LIMITE_ATENCAO = SEMAFORO.amarelo;

/** Tolerância ao comparar a coluna "%" da planilha com o valor recalculado. */
export const TOLERANCIA_PERCENTUAL = 0.005;
