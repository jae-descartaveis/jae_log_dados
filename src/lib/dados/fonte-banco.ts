import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { semanaIso } from '@/lib/importacao/parser';
import { unificarRotas } from '@/lib/regras/rotas';
import { rotuloPessoa } from '@/lib/regras/normalizacao';
import type { Colaborador } from '@/lib/regras/vinculo';
import { eficiencia, retornos, semaforo } from '@/lib/regras/indicadores';
import { chavesPeriodo, chaveDoPeriodo, intervaloDoPeriodo, normalizarPeriodo, type Visao } from './agregacoes';
import { igualarIntervalos, somarDias, type Intervalo, type Lado, type TipoComparacao } from './comparativo';
import { ultimaDataComDevolucoes, type SaidaNF } from './reentregas';
import type { Aviso, BaseDados, DataDisponivel, Devolucao, Entrega, MotivoCatalogo } from './tipos';

/**
 * OTIMIZAÇÃO (item 51): o dashboard carrega SÓ o período escolhido.
 * O que precisa do histórico inteiro vem de consultas leves no banco:
 *  - datas com dados (seletores e faixa de informações): função datas_disponiveis();
 *  - frequência das grafias de rota (unificação de nomes estável): função rotas_frequencia();
 *  - ciclo das NFs (Andamento das reentregas): histórico só das NFs que aparecem no período.
 */

const COLS_E =
  'id,data,id_carga,veiculo,motorista,motorista_transportadora,ajudante,ajudante_transportadora,ajudante2,ajudante2_transportadora,rota,pedidos,realizadas,cancelamento,reentrega,pendentes,recebido_por,status';
const COLS_D = 'id,data,nf,valor_nf,cliente,rota,ajudantes,motorista,veiculo,conferente,motivo,setor,rca,observacao,tratativa';

type IntervaloOuTudo = Intervalo | null;

/** Busca todas as linhas do intervalo, contornando o limite de 1000 por consulta da API. */
async function tudo<T>(sb: SupabaseClient, tabela: string, colunas: string, intervalo: IntervaloOuTudo): Promise<T[]> {
  const saida: T[] = [];
  for (let de = 0; ; de += 1000) {
    let q = sb.from(tabela).select(colunas);
    if (intervalo) q = q.gte('data', intervalo.de).lte('data', intervalo.ate);
    const { data, error } = await q.order('data').order('id').range(de, de + 999);
    if (error) throw new Error(`Erro ao ler ${tabela}: ${error.message}`);
    saida.push(...(data as T[]));
    if (data.length < 1000) return saida;
  }
}

/** Todas as linhas de devolução das NFs informadas, em qualquer data (para o ciclo de cada NF). */
async function historicoDasNFs(sb: SupabaseClient, nfs: string[]): Promise<LinhaD[]> {
  const saida: LinhaD[] = [];
  for (let i = 0; i < nfs.length; i += 200) {
    const { data, error } = await sb.from('devolucoes').select(COLS_D).in('nf', nfs.slice(i, i + 200)).limit(5000);
    if (error) throw new Error(`Erro ao ler o histórico das NFs: ${error.message}`);
    saida.push(...((data ?? []) as unknown as LinhaD[]));
  }
  return saida;
}

/**
 * Saídas das NFs para entrega: em quais romaneios (operações) cada NF apareceu, com a rota
 * (tabela `pedidos`, vinda do Fusion DMS; docs/RELATORIOS_PDF.md, Parte B).
 */
async function saidasDasNFs(sb: SupabaseClient, nfs: string[]): Promise<SaidaNF[]> {
  const linhas: { nf: string; data: string; id_carga: string }[] = [];
  for (let i = 0; i < nfs.length; i += 200) {
    const { data, error } = await sb.from('pedidos').select('nf,data,id_carga').in('nf', nfs.slice(i, i + 200)).limit(10000);
    if (error) throw new Error(`Erro ao ler as saídas das NFs: ${error.message}`);
    linhas.push(...((data ?? []) as typeof linhas));
  }
  // Rota e equipe da operação de cada romaneio (para o card da saída ter o mesmo padrão das devoluções).
  const ops = new Map<string, { rota: string; veiculo: string; motorista: string; ajudantes: string }>();
  const ids = [...new Set(linhas.map((l) => l.id_carga))];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await sb
      .from('entregas')
      .select('data,id_carga,rota,veiculo,motorista,motorista_transportadora,ajudante,ajudante_transportadora,ajudante2,ajudante2_transportadora')
      .in('id_carga', ids.slice(i, i + 200))
      .limit(10000);
    if (error) throw new Error(`Erro ao ler as rotas das saídas: ${error.message}`);
    for (const e of data ?? []) {
      ops.set(`${e.data}|${e.id_carga}`, {
        rota: e.rota,
        veiculo: e.veiculo ?? '',
        motorista: rotuloPessoa(e.motorista ?? '', e.motorista_transportadora),
        ajudantes: [rotuloPessoa(e.ajudante ?? '', e.ajudante_transportadora), rotuloPessoa(e.ajudante2 ?? '', e.ajudante2_transportadora)].filter(Boolean).join(' + '),
      });
    }
  }
  return linhas.map((l) => {
    const op = ops.get(`${l.data}|${l.id_carga}`);
    return { nf: l.nf, data: l.data, idCarga: l.id_carga, rota: op?.rota ?? '', veiculo: op?.veiculo ?? '', motorista: op?.motorista ?? '', ajudantes: op?.ajudantes ?? '' };
  });
}

type LinhaE = {
  data: string; id_carga: string; veiculo: string; motorista: string | null; motorista_transportadora: string | null;
  ajudante: string | null; ajudante_transportadora: string | null; ajudante2: string | null; ajudante2_transportadora: string | null;
  rota: string; pedidos: number; realizadas: number; cancelamento: number; reentrega: number; pendentes: number;
  recebido_por: string | null; status: string;
};
type LinhaD = {
  id: number; data: string; nf: string; valor_nf: number | null; cliente: string | null; rota: string | null; ajudantes: string | null;
  motorista: string | null; veiculo: string | null; conferente: string | null; motivo: string | null; setor: string | null;
  rca: string | null; observacao: string | null; tratativa: 'CANCELAR' | 'REENTREGA' | null;
};

const paraEntrega = (r: LinhaE): Entrega => {
  const ef = eficiencia(r.realizadas, r.pedidos);
  return {
    data: r.data, semana: semanaIso(r.data), mes: r.data.slice(0, 7), idCarga: r.id_carga, veiculo: r.veiculo,
    motorista: r.motorista ?? '', ajudante: r.ajudante ?? '', ajudante2: r.ajudante2 ?? '',
    transportadoras: { motorista: r.motorista_transportadora, ajudante: r.ajudante_transportadora, ajudante2: r.ajudante2_transportadora },
    rota: r.rota, pedidos: r.pedidos, realizadas: r.realizadas, cancelamento: r.cancelamento, reentrega: r.reentrega,
    pendentes: r.pendentes, retornos: retornos(r), eficiencia: ef, semaforo: semaforo(ef),
    recebidoPor: r.recebido_por ?? '', status: r.status,
  };
};

const paraDevolucao = (r: LinhaD): Devolucao => ({
  data: r.data, semana: semanaIso(r.data), mes: r.data.slice(0, 7), nf: r.nf, valor: Number(r.valor_nf ?? 0),
  cliente: r.cliente ?? '', rota: r.rota ?? '', ajudantes: r.ajudantes ?? '', motorista: r.motorista ?? '',
  veiculo: r.veiculo ?? '', conferente: r.conferente ?? '', motivo: r.motivo ?? '', setor: r.setor ?? '',
  rca: r.rca ?? '', observacao: r.observacao ?? '', tratativa: r.tratativa,
});

/**
 * Carrega o necessário para um período.
 * `periodo` ausente = último dia com operação; 'todos' = todo o histórico.
 */
export async function carregarBase(sb: SupabaseClient, pedido: { visao?: string; periodo?: string }): Promise<BaseDados> {
  const visao: Visao = pedido.visao === 'semana' || pedido.visao === 'mes' ? pedido.visao : 'dia';

  const [rpcDatas, rpcRotas, imp, mot, col] = await Promise.all([
    sb.rpc('datas_disponiveis'),
    sb.rpc('rotas_frequencia'),
    sb.from('importacoes').select('arquivo_nome, origem, criado_em, avisos').order('criado_em', { ascending: false }).limit(1).maybeSingle(),
    sb.from('motivos').select('codigo, descricao, setor').order('codigo'),
    sb.from('colaboradores').select('nome, funcao, vinculo').eq('ativo', true),
  ]);
  if (rpcDatas.error) throw new Error(`Erro ao ler as datas disponíveis: ${rpcDatas.error.message}`);
  const datas: DataDisponivel[] = ((rpcDatas.data ?? []) as { data: string; operacoes: number; devolucoes: number }[]).map((x) => ({
    data: x.data,
    operacoes: Number(x.operacoes),
    devolucoes: Number(x.devolucoes),
  }));

  // Período: o pedido, ou o último dia com operação; 'todos' = histórico inteiro.
  const ultimoDiaOp = [...datas].reverse().find((x) => x.operacoes > 0)?.data ?? datas[datas.length - 1]?.data ?? '';
  const periodo = pedido.periodo === 'todos' ? '' : normalizarPeriodo(visao, pedido.periodo ?? '') || (ultimoDiaOp ? chaveDoPeriodo(visao, ultimoDiaOp) : '');
  const intervalo = intervaloDoPeriodo(visao, periodo);

  const [le, ld] = await Promise.all([tudo<LinhaE>(sb, 'entregas', COLS_E, intervalo), tudo<LinhaD>(sb, 'devolucoes', COLS_D, intervalo)]);

  // Ciclo das NFs: histórico completo só das NFs que aparecem no período.
  const doPeriodo = new Set(ld.map((r) => r.id));
  const extras = intervalo ? (await historicoDasNFs(sb, [...new Set(ld.map((r) => r.nf))])).filter((r) => !doPeriodo.has(r.id)) : [];

  const entregas = le.map(paraEntrega);
  const devolucoes = ld.map(paraDevolucao);
  const devolucoesExtras = extras.map(paraDevolucao);
  // Saídas (romaneios do Fusion) das NFs devolvidas: re-entrega confirmada e ligação pela NF.
  const saidasNF = await saidasDasNFs(sb, [...new Set(ld.map((r) => r.nf))]);

  // Mesma rota escrita de formas diferentes vira uma só, com o nome mais usado NO HISTÓRICO.
  const freq = new Map(((rpcRotas.data ?? []) as { rota: string; n: number }[]).map((x) => [x.rota, Number(x.n)]));
  unificarRotas([entregas, devolucoes, devolucoesExtras, saidasNF], freq);

  const u = imp.data;
  return {
    periodo: { visao, periodo },
    datas,
    ultimaImportacao: u ? { arquivo: u.arquivo_nome ?? '', em: u.criado_em, origem: u.origem } : null,
    entregas,
    devolucoes,
    devolucoesCiclo: [...devolucoes, ...devolucoesExtras],
    saidasNF,
    ultimaDataDevolucoes: ultimaDataComDevolucoes(datas),
    motivos: (mot.data ?? []) as MotivoCatalogo[],
    colaboradores: (col.data ?? []) as Colaborador[],
    avisos: (u?.avisos as Aviso[] | undefined) ?? [],
  };
}

// ================================================================== COMPARATIVO (item 52)

export interface PedidoComparativo {
  tipo?: string;
  a?: string;
  b?: string;
  /** '0' desliga o corte no mesmo intervalo quando um período está em andamento. */
  igualar?: string;
}

export interface DadosComparativo {
  tipo: TipoComparacao;
  /** Chaves escolhidas (mês 2026-10, semana 2026-W44, dia 2026-10-01 ou "de..ate" no livre). */
  chaveA: string;
  chaveB: string;
  igualar: boolean;
  igualado: boolean;
  /** Intervalos inteiros dos períodos escolhidos e os efetivamente comparados (após igualar). */
  inteiroA: Intervalo;
  inteiroB: Intervalo;
  A: Lado;
  B: Lado;
  ultimoDia: string;
  datas: DataDisponivel[];
  motivos: MotivoCatalogo[];
}

const RE_LIVRE = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/;

/** Intervalo de uma chave conforme o tipo; null se a chave for inválida. */
export function intervaloDaChave(tipo: TipoComparacao, chave: string): Intervalo | null {
  if (tipo === 'livre') {
    const m = chave.match(RE_LIVRE);
    return m ? (m[1] <= m[2] ? { de: m[1], ate: m[2] } : { de: m[2], ate: m[1] }) : null;
  }
  // Um ou vários valores (ex.: os dias de uma quinzena): do primeiro ao último.
  const chaves = chavesPeriodo(chave);
  const ok = chaves.length > 0 && chaves.length === chavesPeriodo(normalizarPeriodo(tipo, chave)).length;
  return ok ? intervaloDoPeriodo(tipo, chave) : null;
}

/** Padrão: período do último dia com operação (B) × o anterior (A). */
function chavesPadrao(tipo: TipoComparacao, ultimoDia: string, diasOp: string[]): [string, string] {
  if (tipo === 'livre') return [`${somarDias(ultimoDia, -13)}..${somarDias(ultimoDia, -7)}`, `${somarDias(ultimoDia, -6)}..${ultimoDia}`];
  if (tipo === 'dia') return [[...diasOp].reverse().find((d) => d < ultimoDia) ?? ultimoDia, ultimoDia];
  const b = chaveDoPeriodo(tipo, ultimoDia);
  const inicioB = intervaloDoPeriodo(tipo, b)!.de;
  return [chaveDoPeriodo(tipo, somarDias(inicioB, -1)), b];
}

export async function carregarComparativo(sb: SupabaseClient, pedido: PedidoComparativo): Promise<DadosComparativo> {
  const tipo: TipoComparacao = (['mes', 'semana', 'dia', 'livre'] as const).find((t) => t === pedido.tipo) ?? 'mes';
  const [rpcDatas, rpcRotas, mot] = await Promise.all([
    sb.rpc('datas_disponiveis'),
    sb.rpc('rotas_frequencia'),
    sb.from('motivos').select('codigo, descricao, setor').order('codigo'),
  ]);
  if (rpcDatas.error) throw new Error(`Erro ao ler as datas disponíveis: ${rpcDatas.error.message}`);
  const datas: DataDisponivel[] = ((rpcDatas.data ?? []) as { data: string; operacoes: number; devolucoes: number }[]).map((x) => ({
    data: x.data,
    operacoes: Number(x.operacoes),
    devolucoes: Number(x.devolucoes),
  }));
  const diasOp = datas.filter((x) => x.operacoes > 0).map((x) => x.data);
  const ultimoDia = diasOp[diasOp.length - 1] ?? datas[datas.length - 1]?.data ?? '';

  const [padraoA, padraoB] = chavesPadrao(tipo, ultimoDia, diasOp);
  const normal = (c: string) => (tipo === 'livre' ? c : normalizarPeriodo(tipo, c));
  const chaveA = pedido.a && intervaloDaChave(tipo, pedido.a) ? normal(pedido.a) : padraoA;
  const chaveB = pedido.b && intervaloDaChave(tipo, pedido.b) ? normal(pedido.b) : padraoB;
  const inteiroA = intervaloDaChave(tipo, chaveA)!;
  const inteiroB = intervaloDaChave(tipo, chaveB)!;
  const igualar = pedido.igualar !== '0';
  // Corte no mesmo intervalo só com um período de cada lado (vários dias/meses escolhidos = comparação como está).
  const unicos = chavesPeriodo(chaveA).length === 1 && chavesPeriodo(chaveB).length === 1;
  const efetivo = igualar && unicos ? igualarIntervalos(tipo, inteiroA, inteiroB, ultimoDia) : { a: inteiroA, b: inteiroB, igualado: false };

  const [eA, dA, eB, dB] = await Promise.all([
    tudo<LinhaE>(sb, 'entregas', COLS_E, efetivo.a),
    tudo<LinhaD>(sb, 'devolucoes', COLS_D, efetivo.a),
    tudo<LinhaE>(sb, 'entregas', COLS_E, efetivo.b),
    tudo<LinhaD>(sb, 'devolucoes', COLS_D, efetivo.b),
  ]);
  // Histórico das NFs dos dois lados (para "reentregas em aberto").
  const nfs = [...new Set([...dA, ...dB].map((r) => r.nf))];
  const [hist, saidas] = await Promise.all([historicoDasNFs(sb, nfs).then((l) => l.map(paraDevolucao)), saidasDasNFs(sb, nfs)]);
  const ultimaDataDevolucoes = ultimaDataComDevolucoes(datas);

  const vazio = () => ({ devolucoes: [] as Devolucao[], saidas: [] as SaidaNF[], ultimaDataDevolucoes });
  // Vários valores não seguidos (ex.: só as segundas): carrega do primeiro ao último e fica só com os escolhidos.
  const escolhidos = <T extends { data: string }>(chave: string, l: T[]) => {
    const k = chavesPeriodo(chave);
    if (tipo === 'livre' || k.length < 2) return l;
    const set = new Set(k);
    return l.filter((x) => set.has(tipo === 'dia' ? x.data : chaveDoPeriodo(tipo, x.data)));
  };
  const A: Lado = { intervalo: efetivo.a, fe: escolhidos(chaveA, eA).map(paraEntrega), fd: escolhidos(chaveA, dA).map(paraDevolucao), ciclo: vazio() };
  const B: Lado = { intervalo: efetivo.b, fe: escolhidos(chaveB, eB).map(paraEntrega), fd: escolhidos(chaveB, dB).map(paraDevolucao), ciclo: vazio() };
  // Mesma unificação de nomes de rota nos dois lados (senão a mesma rota apareceria com dois nomes).
  const freq = new Map(((rpcRotas.data ?? []) as { rota: string; n: number }[]).map((x) => [x.rota, Number(x.n)]));
  unificarRotas([A.fe, A.fd, B.fe, B.fd, hist, saidas], freq);
  for (const l of [A, B]) {
    const doLado = new Set(l.fd.map((d) => d.nf));
    l.ciclo.devolucoes = hist.filter((d) => doLado.has(d.nf));
    l.ciclo.saidas = saidas.filter((x) => doLado.has(x.nf));
  }

  return {
    tipo, chaveA, chaveB, igualar, igualado: efetivo.igualado, inteiroA, inteiroB, A, B, ultimoDia, datas,
    motivos: (mot.data ?? []) as MotivoCatalogo[],
  };
}
