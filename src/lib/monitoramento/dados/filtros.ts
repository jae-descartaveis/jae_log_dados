import { rotuloPessoa } from '@/lib/monitoramento/regras/normalizacao';
import { CHAVE_VISAO, chavesPeriodo, fmtPeriodo, type Visao } from './agregacoes';
import type { BaseDados } from './tipos';

/**
 * Filtros do dashboard. Os mesmos valores geram a tela e o relatório PDF.
 * Os filtros de lista aceitam vários valores (vazio = todos).
 */
export interface Filtros {
  visao: Visao;
  periodo: string; // '' = todo o histórico
  rota: string[];
  motorista: string[];
  ajudante: string[];
  recebido: string[];
  semaforo: string[];
}

export const CAMPOS_LISTA = ['rota', 'motorista', 'ajudante', 'recebido', 'semaforo'] as const;

export const FILTROS_VAZIOS: Filtros = { visao: 'dia', periodo: '', rota: [], motorista: [], ajudante: [], recebido: [], semaforo: [] };

const em = (lista: string[], v: string) => !lista.length || lista.includes(v);

export function aplicarFiltros(base: Pick<BaseDados, 'entregas' | 'devolucoes'>, f: Filtros) {
  const k = CHAVE_VISAO[f.visao];
  // Período com um ou vários valores (ex.: os dias de uma quinzena).
  const noPeriodo = new Set(chavesPeriodo(f.periodo));
  const fe = base.entregas.filter(
    (e) =>
      (!noPeriodo.size || noPeriodo.has(e[k])) &&
      em(f.rota, e.rota) &&
      em(f.motorista, rotuloPessoa(e.motorista, e.transportadoras.motorista)) &&
      (!f.ajudante.length ||
        f.ajudante.includes(rotuloPessoa(e.ajudante, e.transportadoras.ajudante)) ||
        f.ajudante.includes(rotuloPessoa(e.ajudante2, e.transportadoras.ajudante2))) &&
      em(f.recebido, e.recebidoPor) &&
      em(f.semaforo, e.semaforo ?? ''),
  );
  // Devoluções: período e rota (o nome de bairro da base de devoluções É a rota, REGRAS §8 decisão 6).
  const fdPeriodo = base.devolucoes.filter((d) => !noPeriodo.size || noPeriodo.has(d[k]));
  const fd = fdPeriodo.filter((d) => em(f.rota, d.rota));
  // fdPeriodo: só o período, usado no detalhe da rota para casar devoluções pela placa do veículo.
  return { fe, fd, fdPeriodo };
}

const lista = (rotulo: string, v: string[]) => (v.length <= 3 ? `${rotulo}: ${v.join(', ')}` : `${rotulo}: ${v.slice(0, 3).join(', ')} e mais ${v.length - 3}`);

/** Texto legível dos filtros, para cabeçalho de relatório. */
export function descreverFiltros(f: Filtros): string[] {
  const visao = { dia: 'Diária', semana: 'Semanal', mes: 'Mensal' }[f.visao];
  const partes = [`Visão ${visao}: ${f.periodo ? fmtPeriodo(f.visao, f.periodo) : 'todo o histórico'}`];
  if (f.rota.length) partes.push(lista('Rota', f.rota));
  if (f.motorista.length) partes.push(lista('Motorista', f.motorista));
  if (f.ajudante.length) partes.push(lista('Ajudante', f.ajudante));
  if (f.recebido.length) partes.push(lista('Recebido por', f.recebido));
  if (f.semaforo.length) partes.push(lista('Semáforo', f.semaforo));
  return partes;
}

/** Aceita o formato antigo (texto único) e o novo (lista). */
export function normalizarFiltros(o: Partial<Record<keyof Filtros, unknown>>): Filtros {
  const f: Filtros = { ...FILTROS_VAZIOS };
  if (o.visao === 'dia' || o.visao === 'semana' || o.visao === 'mes') f.visao = o.visao;
  if (typeof o.periodo === 'string') f.periodo = o.periodo;
  for (const c of CAMPOS_LISTA) {
    const v = o[c];
    f[c] = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 200) : typeof v === 'string' && v ? [v] : [];
  }
  return f;
}
