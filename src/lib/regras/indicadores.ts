import { SEMAFORO_GERAL, SEMAFORO_OPERACAO } from './config';

export type Semaforo = 'VERDE' | 'AMARELO' | 'VERMELHO';

export interface Operacao {
  pedidos: number;
  realizadas: number;
  cancelamento: number;
  reentrega: number;
  pendentes: number;
}

/** Eficiência = realizadas / pedidos. Sem pedidos => null (não entra em médias). */
export function eficiencia(realizadas: number, pedidos: number): number | null {
  return pedidos > 0 ? realizadas / pedidos : null;
}

/** Retornos = cancelamentos + reentregas (mesma definição do dashboard HTML). */
export function retornos(op: Pick<Operacao, 'cancelamento' | 'reentrega'>): number {
  return op.cancelamento + op.reentrega;
}

function classificar(ef: number | null, faixas: { verde: number; amarelo: number }): Semaforo | null {
  if (ef === null) return null;
  if (ef >= faixas.verde) return 'VERDE';
  if (ef >= faixas.amarelo) return 'AMARELO';
  return 'VERMELHO';
}

/** Semáforo de uma operação (linha). Sempre recalculado — a coluna da planilha é só conferência. */
export const semaforoOperacao = (ef: number | null) => classificar(ef, SEMAFORO_OPERACAO);

/** Semáforo da eficiência consolidada (dia, semana, mês, rota, ajudante). */
export const semaforoGeral = (ef: number | null) => classificar(ef, SEMAFORO_GERAL);

/**
 * Consolida várias operações. A eficiência do grupo é Σrealizadas / Σpedidos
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
    }),
    { pedidos: 0, realizadas: 0, cancelamento: 0, reentrega: 0, pendentes: 0 },
  );
  const ef = eficiencia(t.realizadas, t.pedidos);
  return { ...t, operacoes: ops.length, retornos: retornos(t), eficiencia: ef, semaforo: semaforoGeral(ef) };
}

/** Confere a identidade realizadas + cancel. + reentr. + pendentes = pedidos. */
export function fechamentoConfere(op: Operacao): boolean {
  return op.realizadas + op.cancelamento + op.reentrega + op.pendentes === op.pedidos;
}
