/**
 * Conferência planilha do dia × base de devoluções (regra 57, 23/11/2026).
 * As duas entradas têm de ser SEMPRE compatíveis: para cada dia, os cancelamentos e as reentregas da planilha
 * diária (operações) devem bater, um a um, com as NFs registradas na base de devoluções (tratativa CANCELAR e
 * REENTREGA). Qualquer diferença é notificada até ser corrigida na planilha de origem.
 *
 * Detalhe por veículo (placa): mostra em que rota está a diferença. A placa da base de devoluções às vezes vem
 * vazia ou diferente; essas NFs aparecem como "sem operação com a mesma placa".
 * Módulo sem dependência de servidor: usado no sino de notificações (banco) e no Ao vivo (planilhas lidas agora).
 */
import { placaChave } from './vales';

export interface ContagemTrat {
  canc: number;
  reent: number;
}
export interface DiferencaRota {
  rota: string;
  veiculo: string;
  planilha: ContagemTrat;
  base: ContagemTrat;
}
export interface DivergenciaDia {
  data: string;
  planilha: ContagemTrat;
  base: ContagemTrat;
  /** 'quantidade' = totais diferentes; 'tratativa' = mesmo total, divisão cancelamento/reentrega diferente. */
  tipo: 'quantidade' | 'tratativa';
  rotas: DiferencaRota[];
  /** NFs da base sem operação com a mesma placa no dia. */
  semPlaca: number;
  /** Identifica esta divergência exata (muda se os números mudarem): usado para "visto". */
  assinatura: string;
}

type Op = { data: string; rota: string; veiculo: string; cancelamento: number; reentrega: number };
type Dev = { data: string; tratativa: string | null; veiculo: string | null };

const total = (c: ContagemTrat) => c.canc + c.reent;
const igual = (a: ContagemTrat, b: ContagemTrat) => a.canc === b.canc && a.reent === b.reent;

export function conferirDevolucoes(ops: Op[], devs: Dev[]): DivergenciaDia[] {
  const dias = new Map<string, { planilha: ContagemTrat; base: ContagemTrat; porPlaca: Map<string, DiferencaRota>; semPlaca: number }>();
  const dia = (d: string) => {
    let x = dias.get(d);
    if (!x) dias.set(d, (x = { planilha: { canc: 0, reent: 0 }, base: { canc: 0, reent: 0 }, porPlaca: new Map(), semPlaca: 0 }));
    return x;
  };
  for (const o of ops) {
    const x = dia(o.data);
    x.planilha.canc += o.cancelamento;
    x.planilha.reent += o.reentrega;
    const k = placaChave(o.veiculo);
    const r = x.porPlaca.get(k) ?? { rota: o.rota, veiculo: o.veiculo, planilha: { canc: 0, reent: 0 }, base: { canc: 0, reent: 0 } };
    r.planilha.canc += o.cancelamento;
    r.planilha.reent += o.reentrega;
    x.porPlaca.set(k, r);
  }
  for (const d of devs) {
    const x = dia(d.data);
    const campo = d.tratativa === 'CANCELAR' ? 'canc' : 'reent';
    x.base[campo]++;
    const r = d.veiculo ? x.porPlaca.get(placaChave(d.veiculo)) : undefined;
    if (r) r.base[campo]++;
    else x.semPlaca++;
  }
  const r: DivergenciaDia[] = [];
  for (const [data, x] of dias) {
    if (igual(x.planilha, x.base)) continue;
    const rotas = [...x.porPlaca.values()].filter((p) => !igual(p.planilha, p.base));
    r.push({
      data,
      planilha: x.planilha,
      base: x.base,
      tipo: total(x.planilha) === total(x.base) ? 'tratativa' : 'quantidade',
      rotas,
      semPlaca: x.semPlaca,
      assinatura: `${data}|${x.planilha.canc}/${x.planilha.reent}|${x.base.canc}/${x.base.reent}`,
    });
  }
  return r.sort((a, b) => b.data.localeCompare(a.data));
}

/** Frase curta da divergência: "planilha do dia 2 cancel. + 2 reent. (4) × base 0 + 0 (0)". */
export function textoDivergencia(d: DivergenciaDia): string {
  const t = (c: ContagemTrat) => `${c.canc} cancel. + ${c.reent} reent. = ${total(c)}`;
  return `planilha do dia ${t(d.planilha)} · base de devoluções ${t(d.base)}`;
}
