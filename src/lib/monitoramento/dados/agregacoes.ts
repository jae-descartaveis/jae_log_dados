import { diaDeOperacao } from '@/lib/monitoramento/regras/calendario';
import { consolidar } from '@/lib/monitoramento/regras/indicadores';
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
    /** Ocorrências = NFs distintas + novas tentativas (cada linha a mais da mesma NF: nova reentrega ou cancelamento depois de reentrega). */
    novasTentativas: devs.length - new Set(devs.map((d) => d.nf)).size,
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
// ---------- período com vários valores ----------
/**
 * O período pode ter VÁRIOS valores do mesmo tipo (dias, semanas ou meses), separados por vírgula:
 * '2026-11-03,2026-11-04,...' (ex.: uma quinzena), '2026-10,2026-11'. '' = todo o histórico.
 */
export const chavesPeriodo = (periodo: string) => (periodo ? periodo.split(',').map((x) => x.trim()).filter(Boolean) : []);
export const juntarPeriodo = (chaves: string[]) => [...new Set(chaves)].sort().join(',');
const FORMATO_CHAVE: Record<Visao, RegExp> = { dia: /^\d{4}-\d{2}-\d{2}$/, semana: /^\d{4}-W\d{2}$/, mes: /^\d{4}-\d{2}$/ };
/** Período vindo de fora (endereço, PDF): só chaves válidas para a visão, ordenadas. */
export const normalizarPeriodo = (visao: Visao, periodo: string) => juntarPeriodo(chavesPeriodo(periodo).filter((k) => FORMATO_CHAVE[visao].test(k)));

/** Primeiro e último dia (corridos) de um período (do primeiro ao último valor escolhido); null = todo o histórico. */
export function intervaloDoPeriodo(visao: Visao, periodo: string): { de: string; ate: string } | null {
  const k = chavesPeriodo(periodo).sort();
  if (!k.length) return null;
  if (visao === 'dia') return { de: k[0], ate: k[k.length - 1] };
  const ultimo = diasCorridos(visao, k[k.length - 1]);
  return { de: diasCorridos(visao, k[0])[0], ate: ultimo[ultimo.length - 1] };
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
  const k = chavesPeriodo(periodo).sort();
  if (!k.length) return null;
  // Visão diária: um dia só não tem série; vários dias (ex.: quinzena) = os dias escolhidos.
  if (visao === 'dia') return k.length > 1 ? k : null;
  return k.flatMap((p) => diasCorridos(visao, p)).filter((d) => diaDeOperacao(d) || diasComDados.has(d));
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

/** Há dia de operação entre duas datas (exclusive)? Usado para dizer se dias escolhidos são seguidos. */
function haBuraco(a: string, b: string) {
  for (let t = Date.parse(`${a}T00:00:00Z`) + 86_400_000; t < Date.parse(`${b}T00:00:00Z`); t += 86_400_000) {
    if (diaDeOperacao(new Date(t).toISOString().slice(0, 10))) return true;
  }
  return false;
}

/**
 * Nome do período, também com vários valores:
 * '01/11 a 14/11 (10 dias)', 'Out/26 + Nov/26', '3 semanas (03Nov a 21Nov)'.
 */
export function fmtPeriodo(visao: Visao, periodo: string): string {
  const k = chavesPeriodo(periodo).sort();
  if (!k.length) return 'Todo o histórico';
  if (k.length === 1) return FMT_PERIODO[visao](k[0]);
  if (visao === 'mes') return k.map(fmtMes).join(' + ');
  if (visao === 'semana') return `${k.length} semanas (${fmtSemana(k[0]).split(' - ')[0]} a ${fmtSemana(k[k.length - 1]).split(' - ')[1]})`;
  const curta = (d: string) => fmtData(d).slice(0, 5);
  const seguidos = k.every((d, i) => i === 0 || !haBuraco(k[i - 1], d));
  if (seguidos) return `${curta(k[0])} a ${fmtData(k[k.length - 1])} (${k.length} dias)`;
  if (k.length <= 4) return k.map(curta).join(', ');
  return `${k.length} dias entre ${curta(k[0])} e ${fmtData(k[k.length - 1])}`;
}

/** "no dia X", "na semana X", "no mês X", "em 01/11 a 14/11 (10 dias)", "em todo o histórico". */
export function quandoPeriodo(visao: Visao, periodo: string): string {
  const k = chavesPeriodo(periodo);
  if (!k.length) return 'em todo o histórico';
  if (k.length > 1) return `em ${fmtPeriodo(visao, periodo)}`;
  return { dia: `no dia ${fmtData(k[0])}`, semana: `na semana ${fmtSemana(k[0])}`, mes: `no mês ${fmtMes(k[0])}` }[visao];
}
