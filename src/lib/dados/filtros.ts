import { CHAVE_VISAO, FMT_PERIODO, type Visao } from './agregacoes';
import type { BaseDados } from './tipos';

/** Filtros do dashboard. Os mesmos valores geram a tela e o relatório PDF. */
export interface Filtros {
  visao: Visao;
  periodo: string; // '' = todo o histórico
  rota: string;
  ajudante: string;
  recebido: string;
  semaforo: string;
}

export const FILTROS_VAZIOS: Filtros = { visao: 'dia', periodo: '', rota: '', ajudante: '', recebido: '', semaforo: '' };

export function aplicarFiltros(base: Pick<BaseDados, 'entregas' | 'devolucoes'>, f: Filtros) {
  const k = CHAVE_VISAO[f.visao];
  const fe = base.entregas.filter(
    (e) =>
      (!f.periodo || e[k] === f.periodo) &&
      (!f.rota || e.rota === f.rota) &&
      (!f.ajudante || e.ajudante === f.ajudante || e.ajudante2 === f.ajudante) &&
      (!f.recebido || e.recebidoPor === f.recebido) &&
      (!f.semaforo || e.semaforo === f.semaforo),
  );
  // Devoluções: só o período filtra (ROTA da base de devoluções é outro conceito, REGRAS §2.2).
  const fd = base.devolucoes.filter((d) => !f.periodo || d[k] === f.periodo);
  return { fe, fd };
}

/** Texto legível dos filtros, para cabeçalho de relatório. */
export function descreverFiltros(f: Filtros): string[] {
  const visao = { dia: 'Diária', semana: 'Semanal', mes: 'Mensal' }[f.visao];
  const partes = [`Visão ${visao}: ${f.periodo ? FMT_PERIODO[f.visao](f.periodo) : 'todo o histórico'}`];
  if (f.rota) partes.push(`Rota: ${f.rota}`);
  if (f.ajudante) partes.push(`Ajudante: ${f.ajudante}`);
  if (f.recebido) partes.push(`Recebido por: ${f.recebido}`);
  if (f.semaforo) partes.push(`Semáforo: ${f.semaforo}`);
  return partes;
}
