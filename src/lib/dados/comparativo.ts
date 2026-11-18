/**
 * COMPARATIVO (item 52): dois períodos, os mesmos indicadores, a diferença e o que a explica.
 * Desenho: docs/COMPARATIVO.md.
 *
 * Regras:
 *  - Período em andamento: por padrão os dois lados são cortados no MESMO intervalo
 *    (ex.: 01–17/10 × 01–17/11), para não comparar mês inteiro com mês pela metade.
 *  - Todo total vem acompanhado de um valor proporcional (por dia de operação ou a cada
 *    100 pedidos), porque períodos têm tamanhos diferentes.
 *  - Cada indicador sabe se é melhor subir ou descer (cor da variação).
 */
import { consolidar } from '@/lib/regras/indicadores';
import { rotuloPessoa } from '@/lib/regras/normalizacao';
import { ciclosNF, type SaidaNF } from './reentregas';
import type { Devolucao, Entrega } from './tipos';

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
}

export interface CicloLado {
  devolucoes: Devolucao[];
  saidas: SaidaNF[];
  ultimaDataDevolucoes: string;
}

export interface Medidas {
  diasOperacao: number;
  pedidos: number;
}
const medidasBase = (l: Pick<Lado, 'fe'>): Medidas => ({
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

export interface Indicador {
  id: string;
  grupo: 'Operação' | 'Devoluções';
  rotulo: string;
  formato: Formato;
  direcao: Direcao;
  proporcao: Proporcao;
  fonte: Fonte;
  /** Valor sobre um conjunto de operações/devoluções (usado também em cada item da quebra). */
  valor: (fe: Entrega[], fd: Devolucao[], ciclo: CicloLado, hoje: string) => number | null;
  /** Devoluções: quais linhas entram no indicador (para listar as notas). */
  linhas?: (fd: Devolucao[]) => Devolucao[];
  ajuda: string;
}

const soma = (l: Devolucao[]) => l.reduce((a, d) => a + d.valor, 0);
const canc = (fd: Devolucao[]) => fd.filter((d) => d.tratativa === 'CANCELAR');
const reent = (fd: Devolucao[]) => fd.filter((d) => d.tratativa !== 'CANCELAR');
const pctRotas = (fe: Entrega[], faixa: 'VERDE' | 'VERMELHO') => {
  const porRota = new Map<string, Entrega[]>();
  for (const e of fe) porRota.set(e.rota, [...(porRota.get(e.rota) ?? []), e]);
  const sems = [...porRota.values()].map((ops) => consolidar(ops).semaforo).filter(Boolean);
  return sems.length ? sems.filter((x) => x === faixa).length / sems.length : null;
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
    id: 'eficiencia', grupo: 'Operação', rotulo: 'Eficiência', formato: 'pct', direcao: 'sobe', proporcao: null, fonte: 'operacao',
    valor: (fe) => consolidar(fe).eficiencia,
    ajuda: 'Realizadas ÷ pedidos no período inteiro. A diferença é em pontos percentuais (p.p.).',
  },
  {
    id: 'rotasVerde', grupo: 'Operação', rotulo: 'Rotas no verde', formato: 'pct', direcao: 'sobe', proporcao: null, fonte: 'operacao',
    valor: (fe) => pctRotas(fe, 'VERDE'),
    ajuda: 'Porcentagem das rotas com eficiência consolidada de 98% ou mais no período.',
  },
  {
    id: 'rotasVermelho', grupo: 'Operação', rotulo: 'Rotas no vermelho', formato: 'pct', direcao: 'desce', proporcao: null, fonte: 'operacao',
    valor: (fe) => pctRotas(fe, 'VERMELHO'),
    ajuda: 'Porcentagem das rotas com eficiência consolidada abaixo de 95% no período.',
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
    valor: (_fe, fd, ciclo, hoje) => {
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
];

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
  if (p === 'dia') return m.diasOperacao ? v / m.diasOperacao : null;
  return m.pedidos ? (v / m.pedidos) * 100 : null;
};

export function comparar(ind: Indicador, A: Lado, B: Lado, hoje: string): Comparacao {
  const a = ind.valor(A.fe, A.fd, A.ciclo, hoje);
  const b = ind.valor(B.fe, B.fd, B.ciclo, hoje);
  const propA = proporcional(ind.proporcao, a, medidasBase(A));
  const propB = proporcional(ind.proporcao, b, medidasBase(B));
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

export const resumoLado = (l: Lado) => ({ ...medidasBase(l), operacoes: l.fe.length, devolucoes: l.fd.length });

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
    const val = (x: { fe: Entrega[]; fd: Devolucao[] }, ciclo: CicloLado) =>
      vazio(x) && ind.formato === 'pct' ? null : ind.valor(x.fe, x.fd, ciclo, hoje) ?? (ind.formato === 'pct' ? null : 0);
    const a = val(g.a, A.ciclo);
    const b = val(g.b, B.ciclo);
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
