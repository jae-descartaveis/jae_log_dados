import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { semanaIso } from '@/lib/monitoramento/importacao/parser';
import { unificarRotas } from '@/lib/monitoramento/regras/rotas';
import { rotuloPessoa } from '@/lib/monitoramento/regras/normalizacao';
import type { Colaborador } from '@/lib/monitoramento/regras/vinculo';
import { eficiencia, eficienciaOp, retornos, semaforo } from '@/lib/monitoramento/regras/indicadores';
import { chavesPeriodo, chaveDoPeriodo, intervaloDoPeriodo, normalizarPeriodo, type Visao } from './agregacoes';
import { chavesPadrao, igualarIntervalos, indicadoresDe, type Intervalo, type Lado, type TipoComparacao } from './comparativo';
import { DIAS_ENTREGA_PRESUMIDA, ultimaDataComDevolucoes, type SaidaNF } from './reentregas';
import { carregarCustosTransportadoras } from './transportadoras';
import type { Aviso, BaseDados, CustoEquipe, DataDisponivel, Devolucao, Entrega, FinOperacao, FinPagamento, MotivoCatalogo } from './tipos';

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
 * (tabela `pedidos`, vinda do Fusion DMS; docs/monitoramento/RELATORIOS_PDF.md, Parte B).
 */
type LinhaPedido = { nf: string; data: string; id_carga: string; cliente_codigo: string | null; valor: number | null };

async function saidasDasNFs(sb: SupabaseClient, nfs: string[]): Promise<SaidaNF[]> {
  const linhas: LinhaPedido[] = [];
  for (let i = 0; i < nfs.length; i += 200) {
    const { data, error } = await sb.from('pedidos').select('nf,data,id_carga,cliente_codigo,valor').in('nf', nfs.slice(i, i + 200)).limit(1000);
    if (error) throw new Error(`Erro ao ler as saídas das NFs: ${error.message}`);
    linhas.push(...((data ?? []) as LinhaPedido[]));
  }
  // Saídas que o Fusion apagou depois (NF tirada do romaneio ao voltar para reentrega): continuam sendo a
  // saída original da NF, com código do cliente e valor (tabela pedidos_removidos, desde 23/11/2026).
  const vistas = new Set(linhas.map((l) => `${l.data}|${l.id_carga}|${l.nf}`));
  for (let i = 0; i < nfs.length; i += 200) {
    const { data, error } = await sb.from('pedidos_removidos').select('nf,data,id_carga,cliente_codigo,valor').in('nf', nfs.slice(i, i + 200)).limit(1000);
    if (error) throw new Error(`Erro ao ler as saídas removidas: ${error.message}`);
    for (const l of (data ?? []) as LinhaPedido[]) {
      const k = `${l.data}|${l.id_carga}|${l.nf}`;
      if (!vistas.has(k)) (vistas.add(k), linhas.push(l));
    }
  }
  return comEquipe(sb, linhas);
}

/**
 * Entregas ao MESMO cliente depois de uma reentrega parada (regra 53, entrega presumida): para cada NF
 * devolvida, as saídas de OUTRAS NFs com o mesmo código de cliente até DIAS_ENTREGA_PRESUMIDA dias corridos
 * depois da última devolução dela. Código da NF: o da própria NF num romaneio; senão, pelo nome do cliente
 * na base de devoluções (outras NFs do mesmo nome que estão no Fusion, só se levar a um código só).
 */
async function entregasAoMesmoCliente(sb: SupabaseClient, devs: { nf: string; data: string; cliente: string | null }[], proprias: SaidaNF[]): Promise<SaidaNF[]> {
  const ultima = new Map<string, { data: string; cliente: string }>();
  for (const d of devs) if (!ultima.has(d.nf) || d.data > ultima.get(d.nf)!.data) ultima.set(d.nf, { data: d.data, cliente: d.cliente ?? '' });
  if (!ultima.size) return [];
  // 1. Código pela própria NF.
  const codigo = new Map<string, string>();
  for (const s of proprias) if (s.cliente) codigo.set(s.nf, s.cliente);
  // 2. Pelo nome do cliente: outras NFs do mesmo nome (base de devoluções) que estão no Fusion.
  const nomes = [...new Set([...ultima].filter(([nf, u]) => !codigo.has(nf) && u.cliente).map(([, u]) => u.cliente))];
  if (nomes.length) {
    const nfsDoNome = new Map<string, string>();
    for (let i = 0; i < nomes.length; i += 100) {
      const { data, error } = await sb.from('devolucoes').select('nf,cliente').in('cliente', nomes.slice(i, i + 100)).limit(1000);
      if (error) throw new Error(`Erro ao ler clientes: ${error.message}`);
      for (const x of data ?? []) nfsDoNome.set(x.nf, x.cliente);
    }
    const codigosDoNome = new Map<string, Set<string>>();
    const lista = [...nfsDoNome.keys()];
    for (let i = 0; i < lista.length; i += 200) {
      const { data, error } = await sb.from('pedidos').select('nf,cliente_codigo').in('nf', lista.slice(i, i + 200)).not('cliente_codigo', 'is', null).limit(1000);
      if (error) throw new Error(`Erro ao ler códigos de cliente: ${error.message}`);
      for (const x of data ?? []) {
        const nome = nfsDoNome.get(x.nf)!;
        codigosDoNome.set(nome, (codigosDoNome.get(nome) ?? new Set()).add(x.cliente_codigo));
      }
    }
    for (const [nf, u] of ultima) {
      const c = codigosDoNome.get(u.cliente);
      if (!codigo.has(nf) && c?.size === 1) codigo.set(nf, [...c][0]);
    }
  }
  if (!codigo.size) return [];
  // 3. Saídas desses clientes na janela de cada NF.
  const datas = [...ultima.values()].map((u) => u.data).sort();
  const ate = new Date(Date.parse(`${datas[datas.length - 1]}T00:00:00Z`) + DIAS_ENTREGA_PRESUMIDA * 86_400_000).toISOString().slice(0, 10);
  const codigos = [...new Set(codigo.values())];
  const linhas: LinhaPedido[] = [];
  for (let i = 0; i < codigos.length; i += 100) {
    for (let de = 0; ; de += 1000) {
      const { data, error } = await sb
        .from('pedidos')
        .select('nf,data,id_carga,cliente_codigo,valor')
        .in('cliente_codigo', codigos.slice(i, i + 100))
        .gt('data', datas[0])
        .lte('data', ate)
        .order('id')
        .range(de, de + 999);
      if (error) throw new Error(`Erro ao ler entregas do mesmo cliente: ${error.message}`);
      linhas.push(...((data ?? []) as LinhaPedido[]));
      if ((data ?? []).length < 1000) break;
    }
  }
  const porCodigo = new Map<string, LinhaPedido[]>();
  for (const l of linhas) porCodigo.set(l.cliente_codigo!, [...(porCodigo.get(l.cliente_codigo!) ?? []), l]);
  const candidatas: (LinhaPedido & { paraNF: string })[] = [];
  for (const [nf, c] of codigo) {
    const u = ultima.get(nf)!;
    const fim = new Date(Date.parse(`${u.data}T00:00:00Z`) + DIAS_ENTREGA_PRESUMIDA * 86_400_000).toISOString().slice(0, 10);
    for (const l of porCodigo.get(c) ?? []) if (l.nf !== nf && l.data > u.data && l.data <= fim) candidatas.push({ ...l, paraNF: nf });
  }
  if (!candidatas.length) return [];
  // A outra NF voltou naquele dia? Então não serve como entrega.
  const voltaram = new Set<string>();
  const outras = [...new Set(candidatas.map((x) => x.nf))];
  for (let i = 0; i < outras.length; i += 200) {
    const { data, error } = await sb.from('devolucoes').select('nf,data').in('nf', outras.slice(i, i + 200)).limit(1000);
    if (error) throw new Error(`Erro ao conferir devoluções: ${error.message}`);
    for (const x of data ?? []) voltaram.add(`${x.nf}|${x.data}`);
  }
  const comOp = await comEquipe(sb, candidatas);
  return comOp.map((s, i) => ({ ...s, paraNF: candidatas[i].paraNF, voltou: voltaram.has(`${s.nf}|${s.data}`) || undefined }));
}

/**
 * Vales de cada operação (ligados pela placa no dia). NÃO mudam a pontualidade & entrega da operação: ficam à parte
 * (pontualidade & entrega dos vales e ponderada só no detalhe da rota e na aba Rotas).
 */
function aplicarVales(entregas: Entrega[], vales: { data: string; idCarga: string | null; status: string | null }[]) {
  const porOp = new Map<string, { n: number; sim: number }>();
  for (const v of vales) {
    if (!v.idCarga) continue;
    const k = `${v.data}|${v.idCarga}`;
    const a = porOp.get(k) ?? { n: 0, sim: 0 };
    a.n++;
    if (v.status === 'SIM') a.sim++;
    porOp.set(k, a);
  }
  for (const e of entregas) {
    const a = porOp.get(`${e.data}|${e.idCarga}`);
    if (!a) continue;
    e.vales = a.n;
    e.valesRealizados = a.sim;
    // A pontualidade & entrega da operação continua SÓ pedidos (vales à parte, decisão de 23/11/2026 à noite).
  }
}

/** Vales ligados a operações num intervalo (só o necessário para a pontualidade & entrega; comparativo). */
async function valesLigados(sb: SupabaseClient, intervalo: Intervalo) {
  const r: { data: string; idCarga: string | null; status: string | null }[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from('vales').select('data,id_carga,status').gte('data', intervalo.de).lte('data', intervalo.ate).not('id_carga', 'is', null).order('data').order('codigo').order('n').range(de, de + 999);
    if (error) throw new Error(`Erro ao ler os vales: ${error.message}`);
    r.push(...(data ?? []).map((x) => ({ data: x.data, idCarga: x.id_carga, status: x.status })));
    if ((data ?? []).length < 1000) return r;
  }
}

/** Vales do intervalo (itens 47 e 54). */
async function carregarVales(sb: SupabaseClient, intervalo: Intervalo): Promise<BaseDados['vales']> {
  const r: Omit<BaseDados['vales'][number], 'ida' | 'desfecho' | 'proxima'>[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb
      .from('vales')
      .select('data,codigo,n,seq,motorista,placa,ajudante,cliente,rota,status,motivo,tratativa,id_carga')
      .gte('data', intervalo.de)
      .lte('data', intervalo.ate)
      .order('data')
      .order('codigo')
      .order('n')
      .range(de, de + 999);
    if (error) throw new Error(`Erro ao ler os vales: ${error.message}`);
    r.push(
      ...(data ?? []).map((x) => ({
        data: x.data, codigo: x.codigo, n: x.n, seq: x.seq, motorista: x.motorista ?? '', placa: x.placa ?? '', ajudante: x.ajudante ?? '',
        cliente: x.cliente ?? '', rota: x.rota ?? '', status: x.status as 'SIM' | 'NÃO' | null, motivo: x.motivo ?? '', tratativa: x.tratativa ?? '', idCarga: x.id_carga,
      })),
    );
    if ((data ?? []).length < 1000) break;
  }
  return comCicloDosVales(sb, r);
}

/** Ciclo de cada vale pelo código (regra 55): ida nº, próxima aparição e desfecho, em todo o histórico. */
async function comCicloDosVales(sb: SupabaseClient, lista: Omit<BaseDados['vales'][number], 'ida' | 'desfecho' | 'proxima'>[]): Promise<BaseDados['vales']> {
  const codigos = [...new Set(lista.map((x) => x.codigo).filter((c) => c !== 'SEM CÓDIGO'))];
  const aparicoes = new Map<string, { data: string; status: string | null }[]>();
  for (let i = 0; i < codigos.length; i += 200) {
    for (let de = 0; ; de += 1000) {
      const { data, error } = await sb.from('vales').select('data,codigo,status').in('codigo', codigos.slice(i, i + 200)).order('data').order('codigo').order('n').range(de, de + 999);
      if (error) throw new Error(`Erro ao ler o ciclo dos vales: ${error.message}`);
      for (const x of data ?? []) aparicoes.set(x.codigo, [...(aparicoes.get(x.codigo) ?? []), { data: x.data, status: x.status }]);
      if ((data ?? []).length < 1000) break;
    }
  }
  return lista.map((v) => {
    const l = v.codigo === 'SEM CÓDIGO' ? [{ data: v.data, status: v.status }] : aparicoes.get(v.codigo) ?? [{ data: v.data, status: v.status }];
    const dias = [...new Set(l.map((x) => x.data))].sort();
    const daqui = l.filter((x) => x.data >= v.data);
    const desfecho = daqui.some((x) => x.status === 'SIM') ? 'SIM' : ((daqui.at(-1)?.status ?? null) as 'SIM' | 'NÃO' | null);
    return { ...v, ida: dias.indexOf(v.data) + 1, proxima: dias.find((d) => d > v.data), desfecho };
  });
}

/**
 * Ocorrências do SAC (aba Qualidade, 01/12/2026) cujo romaneio do Fusion cai no intervalo; as que não
 * acharam romaneio entram pela data da ocorrência.
 */
async function carregarOcorrencias(sb: SupabaseClient, intervalo: Intervalo): Promise<BaseDados['ocorrencias']> {
  const r: BaseDados['ocorrencias'] = [];
  const { de: a, ate: b } = intervalo;
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb
      .from('ocorrencias')
      .select('data,nf,n,cliente_codigo,cliente,motivo,produto,codigo_produto,quantidade,valor_total,setor,conclusao,causador,placa,status_sac,data_romaneio,id_carga')
      .or(`and(data_romaneio.gte.${a},data_romaneio.lte.${b}),and(data_romaneio.is.null,data.gte.${a},data.lte.${b})`)
      .order('data')
      .order('nf')
      .order('n')
      .range(de, de + 999);
    // Tabela ainda não criada (migração 0029 pendente): aba vazia em vez de derrubar o dashboard.
    if (error) {
      if (/ocorrencias/.test(error.message) && /schema cache|does not exist/.test(error.message)) return [];
      throw new Error(`Erro ao ler as ocorrências: ${error.message}`);
    }
    r.push(
      ...(data ?? []).map((x) => ({
        data: x.data, nf: x.nf, n: x.n, clienteCodigo: x.cliente_codigo ?? '', cliente: x.cliente ?? '', motivo: x.motivo ?? '', produto: x.produto ?? '',
        codigoProduto: x.codigo_produto ?? '', quantidade: x.quantidade === null ? null : Number(x.quantidade), valorTotal: x.valor_total === null ? null : Number(x.valor_total),
        setor: x.setor ?? '', conclusao: x.conclusao ?? '', causador: x.causador ?? '', placa: x.placa ?? '', statusSac: x.status_sac ?? '',
        dataRomaneio: x.data_romaneio, idCarga: x.id_carga,
      })),
    );
    if ((data ?? []).length < 1000) break;
  }
  return r;
}

/** Aba Financeiro: valores por operação (função financeiro_operacoes) e custos da equipe do intervalo. */
async function carregarFinanceiro(sb: SupabaseClient, intervalo: Intervalo): Promise<BaseDados['financeiro']> {
  const operacoes: FinOperacao[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.rpc('financeiro_operacoes', { de: intervalo.de, ate: intervalo.ate }).range(de, de + 999);
    if (error) throw new Error(`Erro ao ler o financeiro: ${error.message}`);
    const l = (data ?? []) as { data: string; id_carga: string; pedidos_fusion: number; valor_romaneio: number; valor_devolvido: number; nfs_devolvidas: number; frete: number | null }[];
    operacoes.push(
      ...l.map((x) => ({
        data: x.data,
        idCarga: x.id_carga,
        pedidosFusion: Number(x.pedidos_fusion),
        valorRomaneio: Number(x.valor_romaneio),
        valorDevolvido: Number(x.valor_devolvido),
        nfsDevolvidas: Number(x.nfs_devolvidas),
        frete: x.frete === null ? null : Number(x.frete),
      })),
    );
    if (l.length < 1000) break;
  }
  const custosEquipe: CustoEquipe[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb
      .from('custos_equipe')
      .select('data,pessoa,tipo,seq,valor,utilizado,id_carga,ligacao')
      .gte('data', intervalo.de)
      .lte('data', intervalo.ate)
      .order('data')
      .order('pessoa')
      .order('tipo')
      .order('seq')
      .range(de, de + 999);
    if (error) throw new Error(`Erro ao ler os custos da equipe: ${error.message}`);
    custosEquipe.push(
      ...(data ?? []).map((x) => ({
        data: x.data,
        pessoa: x.pessoa,
        tipo: x.tipo,
        valor: x.valor === null ? null : Number(x.valor),
        utilizado: x.utilizado === null ? null : Number(x.utilizado),
        idCarga: x.id_carga,
        ligacao: x.ligacao,
      })),
    );
    if ((data ?? []).length < 1000) break;
  }
  const pagamentos: FinPagamento[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.rpc('financeiro_pagamentos', { de: intervalo.de, ate: intervalo.ate }).range(de, de + 999);
    if (error) throw new Error(`Erro ao ler as entradas por pagamento: ${error.message}`);
    const l = (data ?? []) as { data: string; id_carga: string; tipo_pagamento: string | null; valor_entregue: number; pedidos: number }[];
    pagamentos.push(...l.map((x) => ({ data: x.data, idCarga: x.id_carga, tipo: x.tipo_pagamento, valor: Number(x.valor_entregue), pedidos: Number(x.pedidos) })));
    if (l.length < 1000) break;
  }
  return { operacoes, custosEquipe, pagamentos };
}

/** Rota e equipe da operação de cada romaneio (o card da saída segue o padrão das devoluções). */
async function comEquipe(sb: SupabaseClient, linhas: LinhaPedido[]): Promise<SaidaNF[]> {
  const ops = new Map<string, { rota: string; veiculo: string; motorista: string; ajudantes: string }>();
  const ids = [...new Set(linhas.map((l) => l.id_carga))];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await sb
      .from('entregas')
      .select('data,id_carga,rota,veiculo,motorista,motorista_transportadora,ajudante,ajudante_transportadora,ajudante2,ajudante2_transportadora')
      .in('id_carga', ids.slice(i, i + 200))
      .limit(1000);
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
    return {
      nf: l.nf, data: l.data, idCarga: l.id_carga, rota: op?.rota ?? '', veiculo: op?.veiculo ?? '', motorista: op?.motorista ?? '', ajudantes: op?.ajudantes ?? '',
      cliente: l.cliente_codigo ?? undefined, valor: l.valor === null ? undefined : Number(l.valor),
    };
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
  const proprias = await saidasDasNFs(sb, [...new Set(ld.map((r) => r.nf))]);
  // Entrega presumida (regra 53): entregas ao mesmo cliente depois de cada reentrega parada.
  const saidasNF = [...proprias, ...(await entregasAoMesmoCliente(sb, [...ld, ...extras], proprias))];

  // Mesma rota escrita de formas diferentes vira uma só, com o nome mais usado NO HISTÓRICO.
  const freq = new Map(((rpcRotas.data ?? []) as { rota: string; n: number }[]).map((x) => [x.rota, Number(x.n)]));
  unificarRotas([entregas, devolucoes, devolucoesExtras, saidasNF], freq);

  // Financeiro (regra 51): do período, ou do histórico inteiro.
  const todoIntervalo = intervalo ?? { de: '2000-01-01', ate: '2999-12-31' };
  const planilha = entregas.map((e) => ({
    data: e.data,
    idCarga: e.idCarga,
    rota: e.rota,
    ajudantes: [
      { nome: e.ajudante, vinculo: e.transportadoras.ajudante },
      { nome: e.ajudante2, vinculo: e.transportadoras.ajudante2 },
    ],
  }));
  const [financeiro, vales, ocorrencias, transportadoras] = await Promise.all([
    carregarFinanceiro(sb, todoIntervalo),
    carregarVales(sb, todoIntervalo),
    carregarOcorrencias(sb, todoIntervalo),
    carregarCustosTransportadoras(sb, todoIntervalo, planilha),
  ]);
  aplicarVales(entregas, vales);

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
    financeiro,
    transportadoras,
    vales,
    ocorrencias,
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
  /** Indicadores escolhidos, separados por vírgula. Sem eles (ou sem a e b), nada é carregado. */
  ind?: string;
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
  /** Indicadores escolhidos (ids). */
  indicadores: string[];
  /** false = ainda falta escolher períodos e indicadores; A e B vêm vazios (pedido de 24/11/2026). */
  carregado: boolean;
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

export async function carregarComparativo(sb: SupabaseClient, pedido: PedidoComparativo): Promise<DadosComparativo> {
  const tipo: TipoComparacao = (['mes', 'semana', 'dia', 'livre'] as const).find((t) => t === pedido.tipo) ?? 'mes';
  const indicadores = indicadoresDe((pedido.ind ?? '').split(',').map((x) => x.trim())).map((x) => x.id);
  const pronto = !!(pedido.a && pedido.b && indicadores.length);
  const [rpcDatas, rpcRotas, mot] = await Promise.all([
    sb.rpc('datas_disponiveis'),
    pronto ? sb.rpc('rotas_frequencia') : Promise.resolve({ data: [] }),
    pronto ? sb.from('motivos').select('codigo, descricao, setor').order('codigo') : Promise.resolve({ data: [] }),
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

  // Nada carregado até a escolha das datas e dos indicadores: só as datas disponíveis, para montar os seletores.
  if (!pronto) {
    const vazioLado = (intervalo: Intervalo): Lado => ({ intervalo, fe: [], fd: [], ciclo: { devolucoes: [], saidas: [], ultimaDataDevolucoes: '' } });
    return {
      tipo, chaveA, chaveB, igualar, igualado: efetivo.igualado, inteiroA, inteiroB, A: vazioLado(efetivo.a), B: vazioLado(efetivo.b), ultimoDia, datas,
      motivos: [], indicadores, carregado: false,
    };
  }

  const [eA, dA, eB, dB] = await Promise.all([
    tudo<LinhaE>(sb, 'entregas', COLS_E, efetivo.a),
    tudo<LinhaD>(sb, 'devolucoes', COLS_D, efetivo.a),
    tudo<LinhaE>(sb, 'entregas', COLS_E, efetivo.b),
    tudo<LinhaD>(sb, 'devolucoes', COLS_D, efetivo.b),
  ]);
  // Histórico das NFs dos dois lados (para "reentregas em aberto").
  const nfs = [...new Set([...dA, ...dB].map((r) => r.nf))];
  const [hist, proprias] = await Promise.all([historicoDasNFs(sb, nfs).then((l) => l.map(paraDevolucao)), saidasDasNFs(sb, nfs)]);
  const saidas = [...proprias, ...(await entregasAoMesmoCliente(sb, hist, proprias))];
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
  // Vales de cada operação nos dois lados (não mudam a pontualidade & entrega; ficam à parte).
  const [vA, vB] = await Promise.all([valesLigados(sb, efetivo.a), valesLigados(sb, efetivo.b)]);
  aplicarVales(A.fe, vA);
  aplicarVales(B.fe, vB);
  // Financeiro: só se algum indicador escolhido precisar.
  if (indicadoresDe(indicadores).some((x) => x.precisa === 'financeiro')) {
    const [fA, fB] = await Promise.all([carregarFinanceiro(sb, efetivo.a), carregarFinanceiro(sb, efetivo.b)]);
    A.fin = { operacoes: escolhidos(chaveA, fA?.operacoes ?? []), custosEquipe: escolhidos(chaveA, fA?.custosEquipe ?? []) };
    B.fin = { operacoes: escolhidos(chaveB, fB?.operacoes ?? []), custosEquipe: escolhidos(chaveB, fB?.custosEquipe ?? []) };
  }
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
    indicadores,
    carregado: true,
  };
}
