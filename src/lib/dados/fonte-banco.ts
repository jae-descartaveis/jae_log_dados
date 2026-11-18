import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { semanaIso } from '@/lib/importacao/parser';
import { unificarRotas } from '@/lib/regras/rotas';
import type { Colaborador } from '@/lib/regras/vinculo';
import { eficiencia, retornos, semaforo } from '@/lib/regras/indicadores';
import { chaveDoPeriodo, intervaloDoPeriodo, type Visao } from './agregacoes';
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

type Intervalo = { de: string; ate: string } | null;

/** Busca todas as linhas do intervalo, contornando o limite de 1000 por consulta da API. */
async function tudo<T>(sb: SupabaseClient, tabela: string, colunas: string, intervalo: Intervalo): Promise<T[]> {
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
  const periodo = pedido.periodo === 'todos' ? '' : pedido.periodo || (ultimoDiaOp ? chaveDoPeriodo(visao, ultimoDiaOp) : '');
  const intervalo = intervaloDoPeriodo(visao, periodo);

  const [le, ld] = await Promise.all([tudo<LinhaE>(sb, 'entregas', COLS_E, intervalo), tudo<LinhaD>(sb, 'devolucoes', COLS_D, intervalo)]);

  // Ciclo das NFs: histórico completo só das NFs que aparecem no período.
  const doPeriodo = new Set(ld.map((r) => r.id));
  const extras = intervalo ? (await historicoDasNFs(sb, [...new Set(ld.map((r) => r.nf))])).filter((r) => !doPeriodo.has(r.id)) : [];

  const entregas = le.map(paraEntrega);
  const devolucoes = ld.map(paraDevolucao);
  const devolucoesExtras = extras.map(paraDevolucao);

  // Mesma rota escrita de formas diferentes vira uma só, com o nome mais usado NO HISTÓRICO.
  const freq = new Map(((rpcRotas.data ?? []) as { rota: string; n: number }[]).map((x) => [x.rota, Number(x.n)]));
  unificarRotas([entregas, devolucoes, devolucoesExtras], freq);

  const u = imp.data;
  return {
    periodo: { visao, periodo },
    datas,
    ultimaImportacao: u ? { arquivo: u.arquivo_nome ?? '', em: u.criado_em, origem: u.origem } : null,
    entregas,
    devolucoes,
    devolucoesCiclo: [...devolucoes, ...devolucoesExtras],
    motivos: (mot.data ?? []) as MotivoCatalogo[],
    colaboradores: (col.data ?? []) as Colaborador[],
    avisos: (u?.avisos as Aviso[] | undefined) ?? [],
  };
}
