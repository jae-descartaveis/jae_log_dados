import { SEMAFORO } from './config';

export type Semaforo = 'VERDE' | 'AMARELO' | 'VERMELHO';

export interface Operacao {
  pedidos: number;
  realizadas: number;
  cancelamento: number;
  reentrega: number;
  pendentes: number;
  /** Vales que saíram junto com a operação (mesma placa no dia) e quantos foram realizados (regra 55). */
  vales?: number;
  valesRealizados?: number;
}

/** Pontualidade & Entrega = realizadas / pedidos. Sem pedidos => null (não entra em médias). */
export function eficiencia(realizadas: number, pedidos: number): number | null {
  return pedidos > 0 ? realizadas / pedidos : null;
}

/**
 * Pontualidade & Entrega da operação = SÓ PEDIDOS: realizadas / pedidos. Decisão de 23/11/2026 (noite), revendo a regra 55:
 * os vales NÃO entram mais na pontualidade & entrega geral; ficam à parte como pontualidade & entrega dos vales, e a ponderada de ambos
 * aparece só no detalhe da rota e na aba Rotas, para dar ideia do desempenho.
 */
export function eficienciaOp(op: Pick<Operacao, 'realizadas' | 'pedidos'>): number | null {
  return eficiencia(op.realizadas, op.pedidos);
}

/** Pontualidade & Entrega dos vales: vales realizados / vales (null sem vale). */
export function eficienciaVales(op: Pick<Operacao, 'vales' | 'valesRealizados'>): number | null {
  return eficiencia(op.valesRealizados ?? 0, op.vales ?? 0);
}

/** Ponderada de pedidos e vales: (realizadas + vales realizados) / (pedidos + vales). Só para leitura de desempenho. */
export function eficienciaPonderada(op: Pick<Operacao, 'realizadas' | 'pedidos' | 'vales' | 'valesRealizados'>): number | null {
  return eficiencia(op.realizadas + (op.valesRealizados ?? 0), op.pedidos + (op.vales ?? 0));
}

/** Retornos = cancelamentos + reentregas (mesma definição do dashboard HTML). */
export function retornos(op: Pick<Operacao, 'cancelamento' | 'reentrega'>): number {
  return op.cancelamento + op.reentrega;
}

/** Semáforo de qualquer pontualidade & entrega (linha ou consolidada). Sempre recalculado —
 *  a coluna SEMÁFORO da planilha é só conferência. */
export function semaforo(ef: number | null): Semaforo | null {
  if (ef === null) return null;
  if (ef >= SEMAFORO.verde) return 'VERDE';
  if (ef >= SEMAFORO.amarelo) return 'AMARELO';
  return 'VERMELHO';
}

/**
 * Consolida várias operações. A pontualidade & entrega do grupo é Σ(realizadas) / Σ(pedidos)
 * (média ponderada), NUNCA a média simples das porcentagens das linhas.
 */
export function consolidar(ops: Operacao[]) {
  const t = ops.reduce(
    (a, o) => ({
      pedidos: a.pedidos + o.pedidos,
      realizadas: a.realizadas + o.realizadas,
      cancelamento: a.cancelamento + o.cancelamento,
      reentrega: a.reentrega + o.reentrega,
      pendentes: a.pendentes + o.pendentes,
      vales: (a.vales ?? 0) + (o.vales ?? 0),
      valesRealizados: (a.valesRealizados ?? 0) + (o.valesRealizados ?? 0),
    }),
    { pedidos: 0, realizadas: 0, cancelamento: 0, reentrega: 0, pendentes: 0, vales: 0, valesRealizados: 0 },
  );
  // Pontualidade & Entrega geral = só pedidos; vales à parte (decisão de 23/11/2026, noite).
  const ef = eficienciaOp(t);
  return { ...t, operacoes: ops.length, retornos: retornos(t), eficiencia: ef, semaforo: semaforo(ef), eficienciaVales: eficienciaVales(t), eficienciaPonderada: eficienciaPonderada(t) };
}

/** Confere a identidade realizadas + cancel. + reentr. + pendentes = pedidos. */
export function fechamentoConfere(op: Operacao): boolean {
  return op.realizadas + op.cancelamento + op.reentrega + op.pendentes === op.pedidos;
}
