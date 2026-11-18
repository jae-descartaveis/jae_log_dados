import { diaDeOperacao } from '@/lib/regras/calendario';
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

/**
 * Resumo das devoluções. Cada LINHA da base é uma ocorrência: a 2ª tentativa de uma NF
 * soma de novo (decisão do usuário, 17/11/2026). `nfs` traz as NFs distintas, para os
 * indicadores que precisam olhar por NF (ex.: Reentregas em aberto).
 */
export function resumoDevolucoes(devs: Devolucao[]) {
  return {
    total: devs.length,
    reentregas: devs.filter((d) => d.tratativa === 'REENTREGA').length,
    cancelamentos: devs.filter((d) => d.tratativa === 'CANCELAR').length,
    nfs: new Set(devs.map((d) => d.nf)).size,
    tentativasReentrega: devs.filter((d) => d.tratativa === 'REENTREGA').length,
    valor: devs.reduce((s, d) => s + d.valor, 0),
    rotas: new Set(devs.map((d) => d.rota).filter(Boolean)).size,
    clientes: new Set(devs.map((d) => d.cliente).filter(Boolean)).size,
  };
}

// ---------- dias de um período ----------
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Todos os dias corridos de uma semana ISO ('2026-W47') ou de um mês ('2026-11'). */
function diasCorridos(visao: 'semana' | 'mes', periodo: string): string[] {
  if (visao === 'semana') {
    const [ano, sem] = periodo.split('-W').map(Number);
    const jan4 = new Date(Date.UTC(ano, 0, 4));
    const segunda = new Date(jan4);
    segunda.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() || 7) - 1) + (sem - 1) * 7);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(segunda);
      d.setUTCDate(segunda.getUTCDate() + i);
      return iso(d);
    });
  }
  const [ano, mes] = periodo.split('-').map(Number);
  const dias: string[] = [];
  for (let d = new Date(Date.UTC(ano, mes - 1, 1)); d.getUTCMonth() === mes - 1; d.setUTCDate(d.getUTCDate() + 1)) dias.push(iso(d));
  return dias;
}

/**
 * Dias do eixo dos gráficos de uma semana ou mês (REGRAS §8, decisão 3):
 * dias de operação (seg a sex, sem feriado nacional) + qualquer dia fora da operação
 * que tenha dado lançado. Para a visão diária ou sem período, retorna null.
 */
/** Primeiro e último dia (corridos) de um período; null = todo o histórico. */
export function intervaloDoPeriodo(visao: Visao, periodo: string): { de: string; ate: string } | null {
  if (!periodo) return null;
  if (visao === 'dia') return { de: periodo, ate: periodo };
  const dias = diasCorridos(visao, periodo);
  return { de: dias[0], ate: dias[dias.length - 1] };
}

/** Chave do período de uma data na visão escolhida (dia, semana ISO ou mês). */
export function chaveDoPeriodo(visao: Visao, data: string): string {
  if (visao === 'dia') return data;
  if (visao === 'mes') return data.slice(0, 7);
  const d = new Date(`${data}T00:00:00Z`);
  const dia = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dia);
  const inicioAno = Date.UTC(d.getUTCFullYear(), 0, 1);
  return `${d.getUTCFullYear()}-W${String(Math.ceil(((d.getTime() - inicioAno) / 86_400_000 + 1) / 7)).padStart(2, '0')}`;
}

export function diasDoPeriodo(visao: Visao, periodo: string, diasComDados: Set<string> = new Set()): string[] | null {
  if (!periodo || visao === 'dia') return null;
  return diasCorridos(visao, periodo).filter((d) => diaDeOperacao(d) || diasComDados.has(d));
}

const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
/** '2026-11-16' -> 'seg 16/11' */
export const fmtDiaSemana = (d: string) => `${DIAS_SEMANA[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;

// ---------- formatação ----------
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const fmtData = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
export const fmtMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
/** Semana ISO -> "16Nov - 20Nov" (segunda a sexta, a semana de operação). */
export const fmtSemana = (s: string) => {
  if (!/^\d{4}-W\d{2}$/.test(s)) return s;
  const dias = diasCorridos('semana', s);
  const f = (d: string) => `${d.slice(8, 10)}${MESES[Number(d.slice(5, 7)) - 1]}`;
  return `${f(dias[0])} - ${f(dias[4])}`;
};
export const FMT_PERIODO: Record<Visao, (s: string) => string> = { dia: fmtData, semana: fmtSemana, mes: fmtMes };
export const fmtNum = (n: number) => n.toLocaleString('pt-BR');
export const fmtPct = (n: number | null, casas = 1) =>
  n === null ? '—' : `${(n * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
export const fmtMoeda = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
