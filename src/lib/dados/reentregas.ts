/**
 * Ciclo de cada NF devolvida: todas as tentativas, em ordem de data (REGRAS §8, item 18).
 * Sem atualização manual: o andamento sai só da comparação dos dados (a NF reaparecendo).
 *
 * Situação da NF:
 *  - "cancelada"    -> alguma tentativa terminou em CANCELAR;
 *  - "entregue"     -> RESERVADO: depende da fonte com as NFs entregues por rota/carga (item 40/45);
 *  - "em andamento" -> todo o resto (reentrega sem confirmação de entrega ainda).
 */
import { diaDeOperacao } from '@/lib/regras/calendario';
import type { Devolucao } from './tipos';

export type SituacaoNF = 'entregue' | 'em_andamento' | 'cancelada';

export interface CicloNF {
  nf: string;
  cliente: string;
  tentativas: Devolucao[]; // em ordem de data
  situacao: SituacaoNF;
  /** Dias de operação desde a primeira devolução até hoje (ou até o cancelamento). */
  diasEmAberto: number;
}

/** Dias de operação (seg a sex, sem feriado) entre duas datas, sem contar o dia inicial. */
function diasOperacao(de: string, ate: string): number {
  let n = 0;
  const d = new Date(`${de}T00:00:00Z`);
  const fim = new Date(`${ate}T00:00:00Z`);
  while (d < fim) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (diaDeOperacao(d.toISOString().slice(0, 10))) n++;
  }
  return n;
}

/** Monta o ciclo de todas as NFs. `entregues` (futuro): NFs confirmadas por outra fonte. */
export function ciclosNF(todas: Devolucao[], hoje: string, entregues: Set<string> = new Set()): Map<string, CicloNF> {
  const porNF = new Map<string, Devolucao[]>();
  for (const d of todas) porNF.set(d.nf, [...(porNF.get(d.nf) ?? []), d]);
  const r = new Map<string, CicloNF>();
  for (const [nf, l] of porNF) {
    const tentativas = [...l].sort((a, b) => a.data.localeCompare(b.data));
    const cancel = tentativas.find((t) => t.tratativa === 'CANCELAR');
    const situacao: SituacaoNF = cancel ? 'cancelada' : entregues.has(nf) ? 'entregue' : 'em_andamento';
    const fim = situacao === 'cancelada' ? cancel!.data : hoje;
    r.set(nf, {
      nf,
      cliente: tentativas[tentativas.length - 1].cliente,
      tentativas,
      situacao,
      diasEmAberto: diasOperacao(tentativas[0].data, fim),
    });
  }
  return r;
}

export const ROTULO_SITUACAO: Record<SituacaoNF, string> = {
  entregue: 'Entregue',
  em_andamento: 'Em andamento',
  cancelada: 'Cancelada',
};
