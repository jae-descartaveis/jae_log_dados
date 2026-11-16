import { consolidar } from '@/lib/regras/indicadores';
import type { Devolucao, Entrega } from './tipos';

export type Visao = 'dia' | 'semana' | 'mes';
export const CHAVE_VISAO: Record<Visao, 'data' | 'semana' | 'mes'> = { dia: 'data', semana: 'semana', mes: 'mes' };

export function agrupar<T, K extends string>(itens: T[], chave: (t: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const it of itens) {
    const k = chave(it);
    const lista = m.get(k);
    if (lista) lista.push(it);
    else m.set(k, [it]);
  }
  return m;
}

export type Consolidado = ReturnType<typeof consolidar>;

export interface LinhaGrupo extends Consolidado {
  chave: string;
  dias: number;
  verde: number;
  amarelo: number;
  vermelho: number;
}

/** Consolida entregas por uma chave (dia, rota, ajudante...). */
export function porGrupo(entregas: Entrega[], chave: (e: Entrega) => string): LinhaGrupo[] {
  return [...agrupar(entregas, chave)].map(([k, ops]) => ({
    chave: k,
    ...consolidar(ops),
    dias: new Set(ops.map((o) => o.data)).size,
    verde: ops.filter((o) => o.semaforo === 'VERDE').length,
    amarelo: ops.filter((o) => o.semaforo === 'AMARELO').length,
    vermelho: ops.filter((o) => o.semaforo === 'VERMELHO').length,
  }));
}

/** Contagem simples ordenada desc. */
export function contar<T>(itens: T[], chave: (t: T) => string): [string, number][] {
  const m = new Map<string, number>();
  for (const it of itens) {
    const k = chave(it) || '(não informado)';
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m].sort((a, b) => b[1] - a[1]);
}

export function resumoDevolucoes(devs: Devolucao[]) {
  return {
    total: devs.length,
    reentregas: devs.filter((d) => d.tratativa === 'REENTREGA').length,
    cancelamentos: devs.filter((d) => d.tratativa === 'CANCELAR').length,
    valor: devs.reduce((s, d) => s + d.valor, 0),
    rotas: new Set(devs.map((d) => d.rota).filter(Boolean)).size,
    clientes: new Set(devs.map((d) => d.cliente).filter(Boolean)).size,
  };
}

// ---------- formatação ----------
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const fmtData = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
export const fmtMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
export const fmtSemana = (s: string) => `Sem. ${s.slice(6)}/${s.slice(2, 4)}`;
export const FMT_PERIODO: Record<Visao, (s: string) => string> = { dia: fmtData, semana: fmtSemana, mes: fmtMes };
export const fmtNum = (n: number) => n.toLocaleString('pt-BR');
export const fmtPct = (n: number | null, casas = 1) =>
  n === null ? '—' : `${(n * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
export const fmtMoeda = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
