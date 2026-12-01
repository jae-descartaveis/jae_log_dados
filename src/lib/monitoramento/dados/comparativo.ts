/**
 * COMPARATIVO (item 52): dois períodos, os mesmos indicadores, a diferença e o que a explica.
 * Desenho: docs/monitoramento/COMPARATIVO.md.
 *
 * Regras:
 *  - Período em andamento: por padrão os dois lados são cortados no MESMO intervalo
 *    (ex.: 01–17/10 × 01–17/11), para não comparar mês inteiro com mês pela metade.
 *  - Todo total vem acompanhado de um valor proporcional (por dia CORRIDO do período ou a cada
 *    100 pedidos), porque períodos têm tamanhos diferentes. Decisão de 26/11/2026: dias corridos, não dias
 *    de operação; período com menos dias de operação tem que aparecer em baixa.
 *  - Cada indicador sabe se é melhor subir ou descer (cor da variação).
 */
import { consolidar } from '@/lib/monitoramento/regras/indicadores';
import { rotuloPessoa } from '@/lib/monitoramento/regras/normalizacao';
import { chaveDoPeriodo, intervaloDoPeriodo } from './agregacoes';
import { ciclosNF, type SaidaNF } from './reentregas';
import type { BaseDados, Devolucao, Entrega } from './tipos';

export type TipoComparacao = 'mes' | 'semana' | 'dia' | 'livre';
export interface Intervalo {
  de: string;
  ate: string;
}

// ------------------------------------------------------------------ datas
const DIA = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const somarDias = (d: string, n: number) => iso(ms(d) + n * DIA);
export const diasEntre = (de: string, ate: string) => Math.round((ms(ate) - ms(de)) / DIA);

/**
 * Corta os dois lados no mesmo intervalo quando um deles ainda está em andamento
 * (vai além do último dia com dados). Ex.: out inteiro × nov até 17 → 01–17/10 × 01–17/11.
 * Não se aplica a dia único nem a intervalo livre (lá o usuário escolhe as datas).
 */
export function igualarIntervalos(tipo: TipoComparacao, a: Intervalo, b: Intervalo, ultimoDia: string) {
  if (tipo === 'dia' || tipo === 'livre' || !ultimoDia) return { a, b, igualado: false };
  const emAndamento = (x: Intervalo) => x.ate > ultimoDia && x.de <= ultimoDia;
  const ref = emAndamento(b) ? b : emAndamento(a) ? a : null;
  if (!ref) return { a, b, igualado: false };
  const n = diasEntre(ref.de, ultimoDia);
  const cortar = (x: Intervalo) => ({ de: x.de, ate: [x.ate, somarDias(x.de, n)].sort()[0] });
  return { a: cortar(a), b: cortar(b), igualado: true };
}

// ------------------------------------------------------------------ dados de um lado
export interface Lado {
  intervalo: Intervalo;
  fe: Entrega[];
  fd: Devolucao[];
  /** Ciclo das NFs do lado: histórico completo das devoluções e as saídas (Fusion), para "reentregas em aberto". */
  ciclo: CicloLado;
  /** Financeiro do lado (só carregado quando algum indicador financeiro foi escolhido). */
  fin?: FinLado;
}

export type FinLado = Pick<NonNullable<BaseDados['financeiro']>, 'operacoes' | 'custosEquipe'>;

/** Contexto do cálculo: ciclo das NFs, financeiro e se é o lado inteiro (custos sem rota só entram no inteiro). */
export interface CtxLado {
  ciclo: CicloLado;
  fin?: FinLado;
  inteiro: boolean;
}

export interface CicloLado {
  devolucoes: Devolucao[];
  saidas: SaidaNF[];
  ultimaDataDevolucoes: string;
}

export interface Medidas {
  /** Dias corridos do período, até o último dia com dados (base do proporcional por dia). */
  diasCorridos: number;
  diasOperacao: number;
  pedidos: number;
}
const medidasBase = (l: Pick<Lado, 'fe' | 'intervalo'>, ultimoDia = ''): Medidas => ({
  diasCorridos: Math.max(0, diasEntre(l.intervalo.de, ultimoDia && l.intervalo.ate > ultimoDia ? ultimoDia : l.intervalo.ate) + 1),
  diasOperacao: new Set(l.fe.map((e) => e.data)).size,
  pedidos: l.fe.reduce((a, e) => a + e.pedidos, 0),
});

// ------------------------------------------------------------------ indicadores
export type Formato = 'num' | 'moeda' | 'pct';
/** 'sobe' = melhor quando aumenta; 'desce' = melhor quando diminui; 'neutro' = só informa. */
export type Direcao = 'sobe' | 'desce' | 'neutro';
/** Valor proporcional mostrado ao lado do total. */
export type Proporcao = 'dia' | 'cem_pedidos' | null;
export type Fonte = 'operacao' | 'devolucoes';
export const GRUPOS = ['Operação', 'Rotas', 'Devoluções', 'Vales', 'Financeiro', 'Equipe'] as const;
export type Grupo = (typeof GRUPOS)[number];

export interface Indicador {
  id: string;
  grupo: Grupo;
  /** Dado extra que o servidor precisa carregar para este indicador. */
  precisa?: 'financeiro';
  rotulo: string;
  formato: Formato;
  direcao: Direcao;
  proporcao: Proporcao;
  fonte: Fonte;
  /** Valor sobre um conjunto de operações/devoluções (usado também em cada item da quebra). */
  valor: (fe: Entrega[], fd: Devolucao[], ctx: CtxLado, hoje: string) => number | null;
  /** Devoluções: quais linhas entram no indicador (para listar as notas). */
  linhas?: (fd: Devolucao[]) => Devolucao[];
  ajuda: string;
}

const soma = (l: Devolucao[]) => l.reduce((a, d) => a + d.valor, 0);
const canc = (fd: Devolucao[]) => fd.filter((d) => d.tratativa === 'CANCELAR');
const reent = (fd: Devolucao[]) => fd.filter((d) => d.tratativa !== 'CANCELAR');
const porRota = (fe: Entrega[]) => {
  const m = new Map<string, Entrega[]>();
  for (const e of fe) (m.get(e.rota) ?? (m.set(e.rota, []), m.get(e.rota)!)).push(e);
  return [...m.values()].map((ops) => consolidar(ops));
};
const pctRotas = (fe: Entrega[], faixa: 'VERDE' | 'VERMELHO') => {
  const porRota = new Map<string, Entrega[]>();
  for (const e of fe) porRota.set(e.rota, [...(porRota.get(e.rota) ?? []), e]);
  const sems = [...porRota.values()].map((ops) => consolidar(ops).semaforo).filter(Boolean);
  return sems.length ? sems.filter((x) => x === faixa).length / sems.length : null;
};

// Financeiro por operação (cache por lado): entradas, frete e custos da equipe ligados à operação.
const cacheFin = new WeakMap<FinLado, { porOp: Map<string, { entradas: number; frete: number; equipe: number; pedidosFusion: number }>; semRota: { data: string; valor: number }[] }>();
function finDe(f: FinLado) {
  let r = cacheFin.get(f);
  if (!r) {
    const porOp = new Map<string, { entradas: number; frete: number; equipe: number; pedidosFusion: number }>();
    const pegar = (k: string) => porOp.get(k) ?? (porOp.set(k, { entradas: 0, frete: 0, equipe: 0, pedidosFusion: 0 }), porOp.get(k)!);
    for (const o of f.operacoes) {
      const x = pegar(`${o.data}|${o.idCarga}`);
      x.entradas += o.valorRomaneio - o.valorDevolvido;
      x.frete += o.frete ?? 0;
      x.pedidosFusion += o.pedidosFusion;
    }
    const semRota: { data: string; valor: number }[] = [];
    for (const c of f.custosEquipe) {
      if (c.idCarga) pegar(`${c.data}|${c.idCarga}`).equipe += c.utilizado ?? 0;
      else semRota.push({ data: c.data, valor: c.utilizado ?? 0 });
    }
    cacheFin.set(f, (r = { porOp, semRota }));
  }
  return r;
}
/** Somas financeiras de um conjunto de operações; custos sem rota só entram no lado inteiro (dos dias das operações). */
function somaFin(fe: Entrega[], ctx: CtxLado) {
  const t = { entradas: 0, frete: 0, equipe: 0, pedidosFusion: 0 };
  if (!ctx.fin) return null;
  const { porOp, semRota } = finDe(ctx.fin);
  for (const e of fe) {
    const x = porOp.get(`${e.data}|${e.idCarga}`);
    if (!x) continue;
    t.entradas += x.entradas;
    t.frete += x.frete;
    t.equipe += x.equipe;
    t.pedidosFusion += x.pedidosFusion;
  }
  if (ctx.inteiro) {
    const dias = new Set(fe.map((e) => e.data));
    for (const c of semRota) if (dias.has(c.data)) t.equipe += c.valor;
  }
  return { ...t, custo: t.frete + t.equipe };
}
const fin = (f: (t: NonNullable<ReturnType<typeof somaFin>>, fe: Entrega[]) => number | null) => (fe: Entrega[], _fd: Devolucao[], ctx: CtxLado) => {
  const t = somaFin(fe, ctx);
  return t ? f(t, fe) : null;
};
const pessoas = (fe: Entrega[], tipo: 'motorista' | 'ajudante') =>
  new Set(
    fe.flatMap((e) =>
      tipo === 'motorista'
        ? [rotuloPessoa(e.motorista, e.transportadoras.motorista)]
        : [rotuloPessoa(e.ajudante, e.transportadoras.ajudante), rotuloPessoa(e.ajudante2, e.transportadoras.ajudante2)],
    ).filter(Boolean),
  ).size;
/** Motoristas-dia: soma, dia a dia, dos motoristas distintos que trabalharam. */
const motoristasDia = (fe: Entrega[]) => {
  const m = new Map<string, Set<string>>();
  for (const e of fe) if (e.motorista) (m.get(e.data) ?? (m.set(e.data, new Set()), m.get(e.data)!)).add(e.motorista);
  return [...m.values()].reduce((a, x) => a + x.size, 0);
};

export const INDICADORES: Indicador[] = [
  {
    id: 'pedidos', grupo: 'Operação', rotulo: 'Pedidos', formato: 'num', direcao: 'neutro', proporcao: 'dia', fonte: 'operacao',
    valor: (fe) => fe.reduce((a, e) => a + e.pedidos, 0),
    ajuda: 'Soma da coluna PEDIDOS da planilha diária.',
  },
  {
    id: 'realizadas', grupo: 'Operação', rotulo: 'Realizadas', formato: 'num', direcao: 'neutro', proporcao: 'dia', fonte: 'operacao',
    valor: (fe) => fe.reduce((a, e) => a + e.realizadas, 0),
    ajuda: 'Pedidos entregues (coluna REALIZADAS).',
  },
  {
    id: 'operacoes', grupo: 'Operação', rotulo: 'Operações', formato: 'num', direcao: 'neutro', proporcao: 'dia', fonte: 'operacao',
    valor: (fe) => fe.length,
    ajuda: 'Linhas da planilha diária: um veículo fazendo uma rota em um dia.',
  },
  {
    id: 'eficiencia', grupo: 'Operação', rotulo: 'Pontualidade & Entrega', formato: 'pct', direcao: 'sobe', proporcao: null, fonte: 'operacao',
    valor: (fe) => consolidar(fe).eficiencia,
    ajuda: 'Realizadas ÷ pedidos no período inteiro. A diferença é em pontos percentuais (p.p.).',
  },
  {
    id: 'rotasVerde', grupo: 'Rotas', rotulo: 'Rotas no verde', formato: 'pct', direcao: 'sobe', proporcao: null, fonte: 'operacao',
    valor: (fe) => pctRotas(fe, 'VERDE'),
    ajuda: 'Porcentagem das rotas com pontualidade & entrega consolidada de 98% ou mais no período.',
  },
  {
    id: 'rotasVermelho', grupo: 'Rotas', rotulo: 'Rotas no vermelho', formato: 'pct', direcao: 'desce', proporcao: null, fonte: 'operacao',
    valor: (fe) => pctRotas(fe, 'VERMELHO'),
    ajuda: 'Porcentagem das rotas com pontualidade & entrega consolidada abaixo de 95% no período.',
  },
  {
    id: 'ocorrencias', grupo: 'Devoluções', rotulo: 'Ocorrências', formato: 'num', direcao: 'desce', proporcao: 'cem_pedidos', fonte: 'devolucoes',
    valor: (_fe, fd) => fd.length, linhas: (fd) => fd,
    ajuda: 'Cancelamentos + reentregas + novas tentativas de reentrega da mesma NF (cada linha da base de devoluções).',
  },
  {
    id: 'cancQtd', grupo: 'Devoluções', rotulo: 'Cancelamentos (qtd.)', formato: 'num', direcao: 'desce', proporcao: 'cem_pedidos', fonte: 'devolucoes',
    valor: (_fe, fd) => canc(fd).length, linhas: canc,
    ajuda: 'Linhas da base de devoluções com tratativa CANCELAR.',
  },
  {
    id: 'cancValor', grupo: 'Devoluções', rotulo: 'Cancelamentos (R$)', formato: 'moeda', direcao: 'desce', proporcao: 'dia', fonte: 'devolucoes',
    valor: (_fe, fd) => soma(canc(fd)), linhas: canc,
    ajuda: 'Soma do valor das NFs canceladas.',
  },
  {
    id: 'reentQtd', grupo: 'Devoluções', rotulo: 'Reentregas (qtd.)', formato: 'num', direcao: 'desce', proporcao: 'cem_pedidos', fonte: 'devolucoes',
    valor: (_fe, fd) => reent(fd).length, linhas: reent,
    ajuda: 'Linhas da base de devoluções com tratativa REENTREGA (cada tentativa conta).',
  },
  {
    id: 'reentValor', grupo: 'Devoluções', rotulo: 'Reentregas (R$)', formato: 'moeda', direcao: 'desce', proporcao: 'dia', fonte: 'devolucoes',
    valor: (_fe, fd) => soma(reent(fd)), linhas: reent,
    ajuda: 'Soma do valor das NFs enviadas para reentrega (cada tentativa conta).',
  },
  {
    id: 'reentAbertas', grupo: 'Devoluções', rotulo: 'Reentregas em aberto (NFs)', formato: 'num', direcao: 'desce', proporcao: null, fonte: 'devolucoes',
    valor: (_fe, fd, { ciclo }, hoje) => {
      const ciclos = ciclosNF(ciclo.devolucoes, hoje, { saidas: ciclo.saidas, ultimaDataDevolucoes: ciclo.ultimaDataDevolucoes });
      return new Set(reent(fd).map((d) => d.nf).filter((nf) => ciclos.get(nf)?.situacao === 'em_andamento')).size;
    },
    linhas: reent,
    ajuda: 'NFs com reentrega no período que, até hoje, não têm desfecho: não foram canceladas nem saíram de novo sem voltar (romaneios do Fusion). Períodos mais antigos tiveram mais tempo para se resolver.',
  },
  {
    id: 'valorArriscado', grupo: 'Devoluções', rotulo: 'Valor arriscado', formato: 'moeda', direcao: 'desce', proporcao: 'dia', fonte: 'devolucoes',
    valor: (_fe, fd) => soma(fd), linhas: (fd) => fd,
    ajuda: 'Soma do valor de todas as NFs devolvidas (reentregas e cancelamentos).',
  },
  // ---------- Operação (mais)
  {
    id: 'retornos', grupo: 'Operação', rotulo: 'Pedidos retornados', formato: 'num', direcao: 'desce', proporcao: 'cem_pedidos', fonte: 'operacao',
    valor: (fe) => fe.reduce((a, e) => a + e.retornos, 0),
    ajuda: 'Cancelamentos + reentregas da planilha diária.',
  },
  {
    id: 'rotasAtivas', grupo: 'Rotas', rotulo: 'Rotas atendidas', formato: 'num', direcao: 'neutro', proporcao: null, fonte: 'operacao',
    valor: (fe) => new Set(fe.map((e) => e.rota)).size,
    ajuda: 'Títulos de rota distintos no período.',
  },
  {
    id: 'rotasAbaixo', grupo: 'Rotas', rotulo: 'Rotas abaixo de 95%', formato: 'num', direcao: 'desce', proporcao: null, fonte: 'operacao',
    valor: (fe) => porRota(fe).filter((r) => r.eficiencia !== null && r.eficiencia < 0.95).length,
    ajuda: 'Quantidade de rotas com pontualidade & entrega consolidada abaixo de 95% no período.',
  },
  {
    id: 'eficienciaMediaRotas', grupo: 'Rotas', rotulo: 'Pontualidade & Entrega média das rotas', formato: 'pct', direcao: 'sobe', proporcao: null, fonte: 'operacao',
    valor: (fe) => {
      const efs = porRota(fe).map((r) => r.eficiencia).filter((x): x is number => x !== null);
      return efs.length ? efs.reduce((a, x) => a + x, 0) / efs.length : null;
    },
    ajuda: 'Média simples da pontualidade & entrega de cada rota (cada rota pesa igual, independente do volume).',
  },
  {
    id: 'pedidosPorRota', grupo: 'Rotas', rotulo: 'Média de pedidos por rota', formato: 'num', direcao: 'neutro', proporcao: null, fonte: 'operacao',
    valor: (fe) => {
      const n = new Set(fe.map((e) => e.rota)).size;
      return n ? fe.reduce((a, e) => a + e.pedidos, 0) / n : null;
    },
    ajuda: 'Pedidos ÷ rotas atendidas no período.',
  },
  {
    id: 'piorRota', grupo: 'Rotas', rotulo: 'Pontualidade & Entrega da pior rota', formato: 'pct', direcao: 'sobe', proporcao: null, fonte: 'operacao',
    valor: (fe) => {
      const efs = porRota(fe).filter((r) => r.pedidos >= 10).map((r) => r.eficiencia).filter((x): x is number => x !== null);
      return efs.length ? Math.min(...efs) : null;
    },
    ajuda: 'Menor pontualidade & entrega consolidada entre as rotas com pelo menos 10 pedidos no período. Abra para ver qual rota e o que mudou.',
  },
  {
    id: 'pedidosPorOperacao', grupo: 'Operação', rotulo: 'Pedidos por operação', formato: 'num', direcao: 'neutro', proporcao: null, fonte: 'operacao',
    valor: (fe) => (fe.length ? fe.reduce((a, e) => a + e.pedidos, 0) / fe.length : null),
    ajuda: 'Média de pedidos em cada operação (veículo + rota + dia).',
  },
  // ---------- Vales
  {
    id: 'vales', grupo: 'Vales', rotulo: 'Vales', formato: 'num', direcao: 'neutro', proporcao: 'dia', fonte: 'operacao',
    valor: (fe) => fe.reduce((a, e) => a + (e.vales ?? 0), 0),
    ajuda: 'Vales que saíram junto com as operações (mesma placa no dia).',
  },
  {
    id: 'valesRealizados', grupo: 'Vales', rotulo: 'Vales realizados', formato: 'num', direcao: 'neutro', proporcao: 'dia', fonte: 'operacao',
    valor: (fe) => fe.reduce((a, e) => a + (e.valesRealizados ?? 0), 0),
    ajuda: 'Vales com STATUS SIM.',
  },
  {
    id: 'eficienciaVales', grupo: 'Vales', rotulo: 'Pontualidade & Entrega dos vales', formato: 'pct', direcao: 'sobe', proporcao: null, fonte: 'operacao',
    valor: (fe) => consolidar(fe).eficienciaVales,
    ajuda: 'Vales realizados ÷ vales levados. Não entra na pontualidade & entrega oficial.',
  },
  {
    id: 'ponderada', grupo: 'Vales', rotulo: 'Pontualidade & Entrega ponderada', formato: 'pct', direcao: 'sobe', proporcao: null, fonte: 'operacao',
    valor: (fe) => consolidar(fe).eficienciaPonderada,
    ajuda: '(Realizadas + vales realizados) ÷ (pedidos + vales). Só para leitura do desempenho.',
  },
  // ---------- Financeiro
  {
    id: 'entradas', grupo: 'Financeiro', precisa: 'financeiro', rotulo: 'Entradas', formato: 'moeda', direcao: 'sobe', proporcao: 'dia', fonte: 'operacao',
    valor: fin((t) => t.entradas),
    ajuda: 'Valor das NFs entregues (romaneios do Fusion menos as devolvidas).',
  },
  {
    id: 'frete', grupo: 'Financeiro', precisa: 'financeiro', rotulo: 'Frete', formato: 'moeda', direcao: 'desce', proporcao: 'dia', fonte: 'operacao',
    valor: fin((t) => t.frete),
    ajuda: 'Frete das operações no Fusion.',
  },
  {
    id: 'custoEquipe', grupo: 'Financeiro', precisa: 'financeiro', rotulo: 'Custos da equipe', formato: 'moeda', direcao: 'desce', proporcao: 'dia', fonte: 'operacao',
    valor: fin((t) => t.equipe),
    ajuda: 'Pedágio, estacionamento etc. (planilha de custos, valor UTILIZADO). Os sem rota definida entram só no total.',
  },
  {
    id: 'custoTotal', grupo: 'Financeiro', precisa: 'financeiro', rotulo: 'Custo total', formato: 'moeda', direcao: 'desce', proporcao: 'dia', fonte: 'operacao',
    valor: fin((t) => t.custo),
    ajuda: 'Frete + custos da equipe.',
  },
  {
    id: 'liquido', grupo: 'Financeiro', precisa: 'financeiro', rotulo: 'Valor líquido', formato: 'moeda', direcao: 'sobe', proporcao: 'dia', fonte: 'operacao',
    valor: fin((t) => t.entradas - t.custo),
    ajuda: 'Entradas − custo total.',
  },
  {
    id: 'pctCusto', grupo: 'Financeiro', precisa: 'financeiro', rotulo: 'Custo sobre as entradas', formato: 'pct', direcao: 'desce', proporcao: null, fonte: 'operacao',
    valor: fin((t) => (t.entradas ? t.custo / t.entradas : null)),
    ajuda: 'Custo total ÷ entradas.',
  },
  {
    id: 'custoPorEntrega', grupo: 'Financeiro', precisa: 'financeiro', rotulo: 'Custo por pedido entregue', formato: 'moeda', direcao: 'desce', proporcao: null, fonte: 'operacao',
    valor: fin((t, fe) => {
      const r = fe.reduce((a, e) => a + e.realizadas, 0);
      return r ? t.custo / r : null;
    }),
    ajuda: 'Custo total ÷ pedidos realizados (planilha diária).',
  },
  {
    id: 'ticket', grupo: 'Financeiro', precisa: 'financeiro', rotulo: 'Ticket médio por pedido', formato: 'moeda', direcao: 'neutro', proporcao: null, fonte: 'operacao',
    valor: fin((t) => (t.pedidosFusion ? t.entradas / t.pedidosFusion : null)),
    ajuda: 'Entradas ÷ pedidos nos romaneios do Fusion.',
  },
  // ---------- Equipe
  {
    id: 'motoristas', grupo: 'Equipe', rotulo: 'Motoristas ativos', formato: 'num', direcao: 'neutro', proporcao: null, fonte: 'operacao',
    valor: (fe) => pessoas(fe, 'motorista'),
    ajuda: 'Motoristas distintos com ao menos uma operação no período.',
  },
  {
    id: 'ajudantes', grupo: 'Equipe', rotulo: 'Ajudantes ativos', formato: 'num', direcao: 'neutro', proporcao: null, fonte: 'operacao',
    valor: (fe) => pessoas(fe, 'ajudante'),
    ajuda: 'Ajudantes distintos com ao menos uma operação no período.',
  },
  {
    id: 'pedidosMotoristaDia', grupo: 'Equipe', rotulo: 'Pedidos por motorista/dia', formato: 'num', direcao: 'neutro', proporcao: null, fonte: 'operacao',
    valor: (fe) => {
      const md = motoristasDia(fe);
      return md ? fe.reduce((a, e) => a + e.pedidos, 0) / md : null;
    },
    ajuda: 'Pedidos ÷ soma, dia a dia, dos motoristas que trabalharam.',
  },
  {
    id: 'retornosMotoristaDia', grupo: 'Equipe', rotulo: 'Retornos por motorista/dia', formato: 'num', direcao: 'desce', proporcao: null, fonte: 'operacao',
    valor: (fe) => {
      const md = motoristasDia(fe);
      return md ? fe.reduce((a, e) => a + e.retornos, 0) / md : null;
    },
    ajuda: 'Pedidos retornados ÷ soma, dia a dia, dos motoristas que trabalharam.',
  },
];

/** Atalho "Principais" na escolha dos indicadores. */
export const PRINCIPAIS = ['pedidos', 'realizadas', 'eficiencia', 'ocorrencias', 'cancQtd', 'reentQtd', 'valorArriscado'];
export const indicadoresDe = (ids: string[]) => INDICADORES.filter((i) => ids.includes(i.id));

/** Padrão: período do último dia com operação (B) × o anterior (A). */
export function chavesPadrao(tipo: TipoComparacao, ultimoDia: string, diasOp: string[]): [string, string] {
  if (!ultimoDia) return ['', ''];
  if (tipo === 'livre') return [`${somarDias(ultimoDia, -13)}..${somarDias(ultimoDia, -7)}`, `${somarDias(ultimoDia, -6)}..${ultimoDia}`];
  if (tipo === 'dia') return [[...diasOp].reverse().find((d) => d < ultimoDia) ?? ultimoDia, ultimoDia];
  const b = chaveDoPeriodo(tipo, ultimoDia);
  const inicioB = intervaloDoPeriodo(tipo, b)!.de;
  return [chaveDoPeriodo(tipo, somarDias(inicioB, -1)), b];
}

/** Valor de um indicador dia a dia (para os gráficos sobrepostos). */
export function serieDiaria(ind: Indicador, l: Lado, hoje: string): { data: string; valor: number | null }[] {
  const dias = [...new Set(l.fe.map((e) => e.data))].sort();
  return dias.map((d) => ({ data: d, valor: ind.valor(l.fe.filter((e) => e.data === d), l.fd.filter((x) => x.data === d), { ciclo: l.ciclo, fin: l.fin, inteiro: true }, hoje) }));
}

// ------------------------------------------------------------------ linha da tabela geral
export interface Comparacao {
  a: number | null;
  b: number | null;
  /** b − a (em fração para 'pct', ou seja, p.p. ÷ 100). */
  diferenca: number | null;
  /** Variação relativa (b − a) ÷ a; null quando a = 0 ou indicador em %. */
  variacao: number | null;
  propA: number | null;
  propB: number | null;
  variacaoProp: number | null;
  /** 'melhor' | 'pior' | 'igual' | 'neutro', pelo total e pelo proporcional. */
  sentido: Sentido;
  sentidoProp: Sentido;
}
export type Sentido = 'melhor' | 'pior' | 'igual' | 'neutro';

const sentidoDe = (dir: Direcao, a: number | null, b: number | null): Sentido => {
  if (a === null || b === null || dir === 'neutro') return 'neutro';
  if (Math.abs(b - a) < 1e-9) return 'igual';
  return (b > a) === (dir === 'sobe') ? 'melhor' : 'pior';
};
const variacaoDe = (a: number | null, b: number | null) => (a === null || b === null || a === 0 ? null : (b - a) / a);

const proporcional = (p: Proporcao, v: number | null, m: Medidas) => {
  if (v === null || !p) return null;
  if (p === 'dia') return m.diasCorridos ? v / m.diasCorridos : null;
  return m.pedidos ? (v / m.pedidos) * 100 : null;
};

export function comparar(ind: Indicador, A: Lado, B: Lado, hoje: string, ultimoDia = ''): Comparacao {
  const a = ind.valor(A.fe, A.fd, { ciclo: A.ciclo, fin: A.fin, inteiro: true }, hoje);
  const b = ind.valor(B.fe, B.fd, { ciclo: B.ciclo, fin: B.fin, inteiro: true }, hoje);
  const propA = proporcional(ind.proporcao, a, medidasBase(A, ultimoDia));
  const propB = proporcional(ind.proporcao, b, medidasBase(B, ultimoDia));
  return {
    a, b,
    diferenca: a === null || b === null ? null : b - a,
    variacao: ind.formato === 'pct' ? null : variacaoDe(a, b),
    propA, propB,
    variacaoProp: variacaoDe(propA, propB),
    sentido: sentidoDe(ind.direcao, a, b),
    sentidoProp: sentidoDe(ind.direcao, propA, propB),
  };
}

export const resumoLado = (l: Lado, ultimoDia = '') => ({ ...medidasBase(l, ultimoDia), operacoes: l.fe.length, devolucoes: l.fd.length });

// ------------------------------------------------------------------ "o que explica a diferença"
export type Dimensao = 'motivo' | 'setor' | 'rota' | 'cliente' | 'motorista' | 'ajudante';
export const DIMENSOES: Record<Fonte, { id: Dimensao; rotulo: string }[]> = {
  devolucoes: [
    { id: 'motivo', rotulo: 'Motivo' },
    { id: 'setor', rotulo: 'Setor' },
    { id: 'rota', rotulo: 'Rota' },
    { id: 'cliente', rotulo: 'Cliente' },
    { id: 'motorista', rotulo: 'Motorista' },
  ],
  operacao: [
    { id: 'rota', rotulo: 'Rota' },
    { id: 'motorista', rotulo: 'Motorista' },
    { id: 'ajudante', rotulo: 'Ajudante' },
  ],
};

const chaveDev = (d: Devolucao, dim: Dimensao) =>
  ({ motivo: d.motivo, setor: d.setor, rota: d.rota, cliente: d.cliente, motorista: d.motorista, ajudante: d.ajudantes })[dim] || '(não informado)';
const chavesOp = (e: Entrega, dim: Dimensao): string[] => {
  if (dim === 'rota') return [e.rota || '(sem rota)'];
  if (dim === 'motorista') return [rotuloPessoa(e.motorista, e.transportadoras.motorista) || '(sem motorista)'];
  return [rotuloPessoa(e.ajudante, e.transportadoras.ajudante), rotuloPessoa(e.ajudante2, e.transportadoras.ajudante2)].filter(Boolean);
};

export interface ItemQuebra {
  chave: string;
  a: number | null;
  b: number | null;
  diferenca: number | null;
  /** Volume do item (pedidos ou ocorrências somados nos dois lados), para dar contexto. */
  volume: number;
  sentido: Sentido;
}

/** Quebra um indicador por uma dimensão: cada item com o valor em A, em B e a diferença (maior impacto primeiro). */
export function quebrar(ind: Indicador, dim: Dimensao, A: Lado, B: Lado, hoje: string): ItemQuebra[] {
  const grupos = new Map<string, { a: { fe: Entrega[]; fd: Devolucao[] }; b: { fe: Entrega[]; fd: Devolucao[] } }>();
  const pegar = (k: string) => {
    let g = grupos.get(k);
    if (!g) grupos.set(k, (g = { a: { fe: [], fd: [] }, b: { fe: [], fd: [] } }));
    return g;
  };
  const distribuir = (l: Lado, lado: 'a' | 'b') => {
    if (ind.fonte === 'devolucoes') for (const d of l.fd) pegar(chaveDev(d, dim))[lado].fd.push(d);
    else for (const e of l.fe) for (const k of chavesOp(e, dim)) pegar(k)[lado].fe.push(e);
  };
  distribuir(A, 'a');
  distribuir(B, 'b');

  const itens: ItemQuebra[] = [...grupos].map(([chave, g]) => {
    const vazio = (x: { fe: Entrega[]; fd: Devolucao[] }) => (ind.fonte === 'devolucoes' ? !x.fd.length : !x.fe.length);
    // Item sem nada num dos lados: para contagens e valores é 0; para % não existe (null).
    const val = (x: { fe: Entrega[]; fd: Devolucao[] }, l: Lado) =>
      vazio(x) && ind.formato === 'pct' ? null : ind.valor(x.fe, x.fd, { ciclo: l.ciclo, fin: l.fin, inteiro: false }, hoje) ?? (ind.formato === 'pct' ? null : 0);
    const a = val(g.a, A);
    const b = val(g.b, B);
    const volume =
      ind.fonte === 'devolucoes' ? g.a.fd.length + g.b.fd.length : [...g.a.fe, ...g.b.fe].reduce((s, e) => s + e.pedidos, 0);
    return { chave, a, b, diferenca: a === null || b === null ? null : b - a, volume, sentido: sentidoDe(ind.direcao, a, b) };
  });
  return itens
    .filter((x) => (x.a ?? 0) !== 0 || (x.b ?? 0) !== 0)
    .sort((x, y) => Math.abs(y.diferenca ?? 0) - Math.abs(x.diferenca ?? 0) || y.volume - x.volume || x.chave.localeCompare(y.chave, 'pt-BR'));
}

/** Notas (linhas da base de devoluções) de um item da quebra, nos dois lados. */
export function notasDoItem(ind: Indicador, dim: Dimensao, chave: string, A: Lado, B: Lado) {
  const sel = (l: Lado) => (ind.linhas ? ind.linhas(l.fd) : l.fd).filter((d) => chaveDev(d, dim) === chave);
  return { a: sel(A), b: sel(B) };
}
