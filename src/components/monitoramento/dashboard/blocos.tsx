'use client';

/**
 * CATÁLOGO DE BLOCOS do dashboard.
 * Cada bloco é usado tanto na tela (abas) quanto no relatório PDF, garantindo números
 * idênticos nos dois (docs/monitoramento/RELATORIOS_PDF.md §1).
 */
import {
  CHAVE_VISAO,
  chaveDoPeriodo,
  chavesPeriodo,
  quandoPeriodo,
  contar,
  diasDoPeriodo,
  fmtDiaSemana,
  FMT_PERIODO,
  fmtData,
  fmtMoeda,
  fmtNum,
  fmtPct,
  porGrupo,
  resumoDevolucoes,
  type LinhaGrupo,
  type Visao,
} from '@/lib/monitoramento/dados/agregacoes';
import { CheckmarkFilled, CloseFilled, InProgress } from '@carbon/icons-react';
import { Fragment, useMemo, useState } from 'react';
import { ciclosNF, DIAS_MALHA_FINA, indicadoresReentrega, ROTULO_SITUACAO, type CicloNF, type SaidaNF, type SituacaoNF } from '@/lib/monitoramento/dados/reentregas';
import type { Aviso, BaseDados, Devolucao, Entrega, MotivoCatalogo } from '@/lib/monitoramento/dados/tipos';
import { chave, rotuloPessoa } from '@/lib/monitoramento/regras/normalizacao';
import { chaveRota } from '@/lib/monitoramento/regras/rotas';
import { placaChave } from '@/lib/monitoramento/dados/vales';
import { nfChave } from '@/lib/monitoramento/dados/ocorrencias';
import type { Colaborador } from '@/lib/monitoramento/regras/vinculo';
import { composicao, resumirPorTransportadora, type CustoRomaneio } from '@/lib/monitoramento/regras/custo-transportadora';
import { LIMITE_ATENCAO, META_EFICIENCIA } from '@/lib/monitoramento/regras/config';
import { consolidar, eficiencia, semaforo, type Semaforo } from '@/lib/monitoramento/regras/indicadores';
import { operacoesDe, type Detalhe } from './DetalheOperacoes';
import { COR } from '@/lib/ui/cores';
import { GraficoDevolucoesTempo, GraficoFinanceiroDias, GraficoFinanceiroLinha, GraficoLinhaDias, GraficoPedidosRealizadas, GraficoSobreposto } from './Graficos';
import { Tabela, type Coluna } from './Tabela';
import { FeedAlertas } from './FeedAlertas';
import { Alerta, Barras, BarrasDivididas, BlocoAlerta, COR_SEMAFORO, Kpi, Kpis, LinhasAlerta, Painel, Ranking, RankingEmpilhado, Sinal } from './ui';
import s from './dashboard.module.css';

export interface Contexto {
  fe: Entrega[];
  fd: Devolucao[];
  visao: Visao;
  /** Período selecionado no filtro ('' = todo o histórico). Define o eixo dos gráficos. */
  periodo: string;
  motivos: MotivoCatalogo[];
  /** Todas as devoluções do banco (sem filtro), para montar o ciclo de cada NF. */
  devolucoesTodas: Devolucao[];
  /** Saídas (romaneios do Fusion) das NFs devolvidas: re-entrega confirmada (docs/monitoramento/RELATORIOS_PDF.md, Parte B). */
  saidasNF: SaidaNF[];
  /** Último dia com a base de devoluções no banco. */
  ultimaDataDevolucoes: string;
  /** Aba Financeiro: valores por operação e custos da equipe do período (regra 51). */
  financeiro?: BaseDados['financeiro'];
  /** Vales do período (itens 47 e 54). */
  vales?: BaseDados['vales'];
  /** Custo por transportadora de cada romaneio do período (11/12/2026). */
  transportadoras?: BaseDados['transportadoras'];
  /** Ocorrências do SAC do período (aba Qualidade, 01/12/2026). */
  ocorrencias?: BaseDados['ocorrencias'];
  /** Cadastro de vínculo próprio × externo (vazio até a informação chegar). */
  colaboradores: Colaborador[];
  avisos: Aviso[];
  /** Filtros completos da tela (o feed de alertas aplica os mesmos filtros aos períodos de comparação). */
  filtros?: import('@/lib/monitoramento/dados/filtros').Filtros;
  /** true no relatório PDF: tabelas sem busca/paginação/rolagem. */
  impressao?: boolean;
  /** Máx. de linhas por tabela no PDF (null = completa). */
  limiteLinhas?: number | null;
  /** Na tela: abre o Resumo filtrado num dia (aba "Por dia"). Ausente no PDF. */
  irParaDia?: (data: string) => void;
  /** Na tela: abre o pop-up com todas as operações de uma rota, motorista ou ajudante. Ausente no PDF. */
  abrirDetalhe?: (d: Detalhe) => void;
}

// ------------------------------------------------------------------ dados derivados (cache por filtro)
type Participacao = Entrega & { nome: string };
const cache = new WeakMap<Entrega[], ReturnType<typeof calcular>>();
function calcular(fe: Entrega[]) {
  const rotas = porGrupo(fe, (e) => e.rota);
  // Pessoas identificadas com a transportadora entre parênteses (REGRAS §8, decisão 4).
  const participacoes: Participacao[] = fe.flatMap((e) =>
    [rotuloPessoa(e.ajudante, e.transportadoras.ajudante), rotuloPessoa(e.ajudante2, e.transportadoras.ajudante2)].filter(Boolean).map((nome) => ({ ...e, nome })),
  );
  const ajudantes = porGrupo(participacoes, (e) => (e as Participacao).nome);
  const motoristas = porGrupo(fe.filter((e) => e.motorista), (e) => rotuloPessoa(e.motorista, e.transportadoras.motorista));
  return { total: consolidar(fe), rotas, ajudantes, motoristas, dias: porGrupo(fe, (e) => e.data).sort((a, b) => a.chave.localeCompare(b.chave)) };
}
function d(fe: Entrega[]) {
  let r = cache.get(fe);
  if (!r) cache.set(fe, (r = calcular(fe)));
  return r;
}

// ------------------------------------------------------------------ eixo de tempo dos gráficos do Resumo
/**
 * - Diária com um dia escolhido  -> não há série no tempo (gráficos por rota/motivo).
 * - Semanal/mensal com período   -> eixo = dias de seg a sáb da semana / do mês.
 * - Sem período (todo histórico) -> eixo = cada dia, semana ou mês com dados.
 */
function eixoTempo(c: Contexto, comDevolucoes: boolean): { chaves: string[]; rotulos: string[]; chave: (x: { data: string; semana: string; mes: string }) => string } | null {
  if (c.visao === 'dia' && chavesPeriodo(c.periodo).length === 1) return null;
  // Dias fora da operação (sáb, dom, feriado) só entram se tiverem dado lançado.
  const comDados = new Set([...c.fe, ...(comDevolucoes ? c.fd : [])].map((x) => x.data));
  const dias = diasDoPeriodo(c.visao, c.periodo, comDados);
  if (dias) return { chaves: dias, rotulos: dias.map(fmtDiaSemana), chave: (x) => x.data };
  const k = CHAVE_VISAO[c.visao];
  const chaves = [...new Set([...c.fe, ...(comDevolucoes ? c.fd : [])].map((x) => x[k]))].sort();
  return { chaves, rotulos: chaves.map(FMT_PERIODO[c.visao]), chave: (x) => x[k] };
}

// ------------------------------------------------------------------ vales (itens 47 e 54)
/**
 * Vales das operações FILTRADAS: os ligados a uma operação do filtro (pela placa) e, dos sem operação,
 * os dos dias do filtro. Rota do vale = a da operação ligada; sem operação, a escrita na planilha de vales.
 */
const cacheVales = new WeakMap<Entrega[], ReturnType<typeof montarVales>>();
/** Rota dos vales sem placa: a informação se perdeu (o motorista não repassou a placa para o controle). */
const SEM_PLACA = '(sem placa: rota não informada)';
export function calcularVales(c: Contexto) {
  let r = cacheVales.get(c.fe);
  if (!r) cacheVales.set(c.fe, (r = montarVales(c)));
  return r;
}
function montarVales(c: Contexto) {
  const ops = new Map(c.fe.map((e) => [`${e.data}|${e.idCarga}`, e]));
  const dias = new Set(c.fe.map((e) => e.data));
  const lista = (c.vales ?? [])
    .filter((x) => (x.idCarga ? ops.has(`${x.data}|${x.idCarga}`) : dias.has(x.data)))
    // Sem placa = informação perdida (o motorista não deixou a placa para o controle; decisão de 24/11/2026): o vale
    // fica guardado e entra nos totais, mas sem rota específica. Com placa e sem operação = ida só de vales.
    .map((x) => ({ ...x, rotaOp: (x.idCarga && ops.get(`${x.data}|${x.idCarga}`)?.rota) || (x.placa ? x.rota || '(sem rota)' : SEM_PLACA) }));
  const sim = lista.filter((x) => x.status === 'SIM').length;
  const nao = lista.filter((x) => x.status === 'NÃO').length;
  // Sem STATUS: reprogramado se o código reaparece em outro dia; senão, sem retorno (ainda).
  const reprogramados = lista.filter((x) => !x.status && x.proxima).length;
  const codigos = new Map<string, (typeof lista)[number]>();
  for (const x of lista) if (x.codigo !== 'SEM CÓDIGO') codigos.set(x.codigo, x); // a última ida no filtro
  const resolvidos = [...codigos.values()].filter((x) => x.desfecho === 'SIM').length;
  // Por rota: vales + pedidos/realizadas das operações da rota (planilha diária).
  const porRota = new Map<string, { rota: string; vales: number; sim: number; nao: number; reprog: number; pedidos: number; realizadas: number }>();
  const linha = (rota: string) => {
    if (!porRota.has(rota)) porRota.set(rota, { rota, vales: 0, sim: 0, nao: 0, reprog: 0, pedidos: 0, realizadas: 0 });
    return porRota.get(rota)!;
  };
  for (const x of lista) {
    const l = linha(x.rotaOp);
    l.vales++;
    if (x.status === 'SIM') l.sim++;
    if (x.status === 'NÃO') l.nao++;
    if (!x.status && x.proxima) l.reprog++;
  }
  for (const e of c.fe) {
    if (!porRota.has(e.rota)) continue; // só rotas que levaram vale
    const l = porRota.get(e.rota)!;
    l.pedidos += e.pedidos;
    l.realizadas += e.realizadas;
  }
  return { lista, total: lista.length, sim, nao, reprogramados, semRetorno: lista.length - sim - nao - reprogramados, porRota, distintos: codigos.size, resolvidos };
}

/** Vales de uma rota no período (abre ao clicar no nome da rota). */
function ValesDaRota({ lista }: { lista: ReturnType<typeof calcularVales>['lista'] }) {
  const ordenados = [...lista].sort((a, b) => b.data.localeCompare(a.data) || a.codigo.localeCompare(b.codigo));
  if (!ordenados.length) return <div className={s.vazio}>Nenhum vale desta rota no período.</div>;
  return (
    <table className={s.notasMotivo}>
      <thead>
        <tr>
          <th>Data</th>
          <th>Código</th>
          <th>Cliente</th>
          <th>Placa</th>
          <th>Motorista</th>
          <th data-num>Ida</th>
          <th>Status</th>
          <th>Motivo</th>
        </tr>
      </thead>
      <tbody>
        {ordenados.map((x, i) => (
          <tr key={`${x.data}-${x.codigo}-${i}`}>
            <td>{fmtData(x.data)}</td>
            <td className="mono">{x.codigo}</td>
            <td>{x.cliente}</td>
            <td className="mono">{x.placa}</td>
            <td>{x.motorista}</td>
            <td data-num>{x.ida}ª</td>
            <td style={{ color: x.status === 'SIM' ? 'var(--verde)' : x.status === 'NÃO' ? 'var(--vermelho)' : undefined }}>{statusVale(x)}</td>
            <td style={{ color: 'var(--texto-sec)' }}>{x.motivo}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Quanto os vales pesariam na pontualidade & entrega: por rota e no período, só pedidos (oficial) × ponderada com os vales.
 * Só operações com vale ligado pela placa.
 */
export function impactoVales(c: Contexto) {
  const t = consolidar(c.fe);
  const so = eficiencia(t.realizadas, t.pedidos);
  const rotas = porGrupo(c.fe, (e) => e.rota)
    .filter((g) => (g.vales ?? 0) > 0)
    .map((g) => {
      const antes = eficiencia(g.realizadas, g.pedidos);
      return { rota: g.chave, antes, depois: g.eficienciaPonderada, queda: (antes ?? 0) - (g.eficienciaPonderada ?? 0), vales: g.vales ?? 0, valesRealizados: g.valesRealizados ?? 0 };
    })
    .sort((a, b) => b.queda - a.queda);
  return {
    geral: { antes: so, depois: t.eficienciaPonderada, queda: (so ?? 0) - (t.eficienciaPonderada ?? 0), vales: t.vales ?? 0, valesRealizados: t.valesRealizados ?? 0 },
    rotas,
    mudaramFaixa: rotas.filter((r) => semaforo(r.antes) !== semaforo(r.depois)),
  };
}

/**
 * Pontualidade & Entrega total das operações COM vale × SEM vale, só no período selecionado (pedido de 23/11/2026).
 * Com vale = a operação levou ao menos um vale (pela placa). Pontualidade & Entrega oficial = só pedidos; vales à parte.
 * Se um dos grupos estiver vazio no período, sinaliza.
 */
function ComSemVale({ c }: { c: Contexto }) {
  const com = c.fe.filter((e) => (e.vales ?? 0) > 0);
  const sem = c.fe.filter((e) => !(e.vales ?? 0));
  const tc = consolidar(com);
  const ts = consolidar(sem);
  const dif = tc.eficiencia !== null && ts.eficiencia !== null ? (tc.eficiencia - ts.eficiencia) * 100 : null;
  return (
    <Painel titulo="Pontualidade & Entrega: operações sem vale × com vale" sub={`Só o período selecionado · ${fmtNum(c.fe.length)} operação(ões)`} ajuda={AJUDA.comSemVale}>
      <Kpis>
        <Kpi
          rotulo="Sem vale"
          eficiencia
          valor={sem.length ? fmtPct(ts.eficiencia) : '—'}
          semaforo={sem.length ? ts.semaforo : null}
          contexto={sem.length ? `${fmtNum(sem.length)} op. · ${fmtNum(ts.pedidos)} pedidos` : 'Nenhuma operação sem vale no período'}
        />
        <Kpi
          rotulo="Com vale"
          eficiencia
          valor={com.length ? fmtPct(tc.eficiencia) : '—'}
          semaforo={com.length ? tc.semaforo : null}
          contexto={
            com.length
              ? `${fmtNum(com.length)} op. · ${fmtNum(tc.pedidos)} pedidos · ${fmtNum(tc.vales ?? 0)} vales (pontualidade & entrega dos vales ${fmtPct(tc.eficienciaVales)}, ponderada ${fmtPct(tc.eficienciaPonderada)})`
              : 'Nenhuma operação com vale no período'
          }
        />
        <Kpi
          rotulo="Diferença"
          valor={dif === null ? '—' : `${dif >= 0 ? '+' : '−'}${Math.abs(dif).toFixed(2).replace('.', ',')} p.p.`}
          semaforo={dif === null ? null : dif < 0 ? 'VERMELHO' : 'VERDE'}
          contexto={dif === null ? 'Falta um dos grupos para comparar' : 'com vale − sem vale'}
        />
      </Kpis>
      {(!com.length || !sem.length) && (
        <div style={{ marginTop: 8 }}>
          <Alerta tipo="info">{!com.length ? 'Não há operações com vale' : 'Não há operações sem vale'} no período selecionado: a comparação fica incompleta.</Alerta>
        </div>
      )}
    </Painel>
  );
}

/** Status de uma ida do vale: SIM, NÃO, reprogramado (sem STATUS e reapareceu) ou sem retorno (ainda). */
const statusVale = (x: { status: 'SIM' | 'NÃO' | null; proxima?: string }) =>
  x.status ?? (x.proxima ? `reprogramado (${fmtData(x.proxima)})` : 'sem retorno');

/** Agrupa o motivo (texto livre) dos vales não realizados nos casos mais comuns. */
function grupoMotivoVale(m: string): string {
  const t = chave(m);
  if (!t) return 'Sem motivo informado';
  if (/^FTH$|FALTA DE TEMPO|HORARIO|ALMOCO|FORA DE HORARIO|SO RECEBE|SO ABRE|ABRE SOMENTE|A PARTIR DE/.test(t)) return 'Falta de tempo hábil / horário do cliente';
  if (/FECHADO/.test(t)) return 'Cliente fechado';
  if (/AUSENTE|NAO ESTAVA NO LOCAL|NAO SE ENCONTRA|NINGUEM|NGM|NAO ATENDEU|NAO ESTAVA PRESENTE|NAO ESTAVA NA EMPRESA|SEM LIBERACAO/.test(t)) return 'Cliente ou responsável ausente';
  if (/CARREGAD|NAO ESTAVA NO (CARRO|VEICULO)|NAO LOCALIZ.* (NO )?VEICULO|NAO ENCONTRARAM|NAO ACHARAM|ESQUECEU NO CARRO|VALE NAO ESTAVA/.test(t)) return 'Material ou vale não carregado';
  if (/AVARIAD|DEFEITO/.test(t)) return 'Material avariado';
  if (/FORA DE ROTA|ROTA DA|VEICULO DA/.test(t)) return 'Fora de rota';
  if (/ENDERECO|END ERRADO/.test(t)) return 'Endereço errado';
  if (/JA FOI|JA RECEB|JA RECOLH|JA RETIR|JA REALIZ|JA DEVOLV|JA ENTREG|TROCA JA|JA TROUXE/.test(t)) return 'Já resolvido antes';
  if (/NAO QUER|DESISTIU|FICOU COM|RETEVE|UTILIZOU|USOU|NAO PRECISA|NAO RECONHEC|DESCONHECE|RECUSOU|NAO HOUVE FALTA|OUTRO FORNECEDOR/.test(t)) return 'Cliente recusou ou desistiu';
  if (/ERRAD|INCORRET|DIVERGENT|DESACORDO|QUER |QUERIA/.test(t)) return 'Material ou vale incorreto';
  return 'Outros';
}

// ------------------------------------------------------------------ financeiro (regra 51)
type Valores = { entradas: number; frete: number; equipe: number; custo: number; liquido: number };
const zerado = (): Valores => ({ entradas: 0, frete: 0, equipe: 0, custo: 0, liquido: 0 });
const somar = (a: Valores, b: Omit<Valores, 'custo' | 'liquido'>) => {
  a.entradas += b.entradas;
  a.frete += b.frete;
  a.equipe += b.equipe;
  a.custo = a.frete + a.equipe;
  a.liquido = a.entradas - a.custo;
};

/**
 * Valores das operações FILTRADAS (fe), pela chave dia + ID de carga:
 * entradas = valor das NFs no romaneio − as que voltaram no dia; frete = "CUSTO / FRETE" do Fusion;
 * equipe = UTILIZADO da planilha de custos ligado à operação. Lançamentos sem rota definida entram no
 * total (dos dias filtrados), mas não nas rotas.
 */
const cacheFin = new WeakMap<Entrega[], ReturnType<typeof montarFinanceiro>>();
// ------------------------------------------------------------------ transportadoras (11/12/2026)
const cacheTransp = new WeakMap<Entrega[], ReturnType<typeof montarTransportadoras>>();
export function calcularTransportadoras(c: Contexto) {
  let r = cacheTransp.get(c.fe);
  if (!r) cacheTransp.set(c.fe, (r = montarTransportadoras(c)));
  return r;
}
function montarTransportadoras(c: Contexto) {
  // Só os romaneios das operações do filtro (rota, motorista...).
  const chaves = new Set(c.fe.map((e) => `${e.data}|${e.idCarga}`));
  const linhas = (c.transportadoras?.linhas ?? []).filter((l) => chaves.has(`${l.data}|${l.idCarga}`));
  const resumo = resumirPorTransportadora(linhas);
  const comT = linhas.filter((l) => l.transportadora);
  return {
    disponivel: c.transportadoras?.disponivel ?? false,
    aConfirmar: c.transportadoras?.aConfirmar ?? [],
    linhas,
    resumo,
    conecta: resumo.find((r) => r.transportadora === 'CONECTA'),
    totalTransportadoras: comT.reduce((a, l) => a + l.total, 0),
    romaneios: comT.length,
    conferir: comT.filter((l) => l.pontos.length).length,
  };
}

function DetalheCustoRomaneio({ l }: { l: CustoRomaneio }) {
  const VINC = { transportadora: 'da transportadora', conecta: 'Conecta', jae: 'JAE' } as const;
  const FONTE = { romaneio: 'romaneio', planilha: 'planilha', ambos: 'romaneio e planilha' } as const;
  return (
    <div style={{ display: 'grid', gap: 8, padding: '4px 0' }}>
      <div>
        <span className="rotulo">Veículo</span> {l.veiculo ?? '—'}
        {l.destino ? <> · destino {l.destino}</> : null}
      </div>
      <div>
        <span className="rotulo">Valor</span> {composicao(l)}
        {l.valorConecta ? ` · Conecta ${fmtMoeda(l.valorConecta)}` : ''}
        {l.mudouDepois && l.fusionUltimo !== null ? ` · o Fusion mudou depois para ${fmtMoeda(l.fusionUltimo)} (não entra)` : ''}
      </div>
      <div>
        <span className="rotulo">Ajudantes</span>{' '}
        {l.ajudantes.length ? l.ajudantes.map((a) => `${a.nome} (${VINC[a.vinculo]}, ${FONTE[a.fonte]})`).join(' · ') : 'nenhum'}
      </div>
      {l.pontos.map((p) => (
        <Alerta key={p} tipo="aviso">
          {p}
        </Alerta>
      ))}
    </div>
  );
}

export function calcularFinanceiro(c: Contexto) {
  let r = cacheFin.get(c.fe);
  if (!r) cacheFin.set(c.fe, (r = montarFinanceiro(c)));
  return r;
}
function montarFinanceiro(c: Contexto) {
  const ops = new Map((c.financeiro?.operacoes ?? []).map((x) => [`${x.data}|${x.idCarga}`, x]));
  const chaves = new Set(c.fe.map((e) => `${e.data}|${e.idCarga}`));
  const dias = new Set(c.fe.map((e) => e.data));
  const equipePorOp = new Map<string, number>();
  const custosEquipe = (c.financeiro?.custosEquipe ?? []).filter((x) => (x.idCarga ? chaves.has(`${x.data}|${x.idCarga}`) : dias.has(x.data)));
  for (const x of custosEquipe) if (x.idCarga) equipePorOp.set(`${x.data}|${x.idCarga}`, (equipePorOp.get(`${x.data}|${x.idCarga}`) ?? 0) + (x.utilizado ?? 0));
  const semRota = custosEquipe.filter((x) => !x.idCarga);
  const total = zerado();
  const porDia = new Map<string, Valores>();
  const porRota = new Map<string, Valores & { rota: string; operacoes: number }>();
  let opsComRomaneio = 0, opsSemFrete = 0, pedidosFusion = 0;
  for (const e of c.fe) {
    const k = `${e.data}|${e.idCarga}`;
    const o = ops.get(k);
    if (o?.pedidosFusion) opsComRomaneio++;
    if (!o || o.frete === null) opsSemFrete++;
    pedidosFusion += o?.pedidosFusion ?? 0;
    const v = { entradas: o ? o.valorRomaneio - o.valorDevolvido : 0, frete: o?.frete ?? 0, equipe: equipePorOp.get(k) ?? 0 };
    somar(total, v);
    if (!porDia.has(e.data)) porDia.set(e.data, zerado());
    somar(porDia.get(e.data)!, v);
    if (!porRota.has(e.rota)) porRota.set(e.rota, { ...zerado(), rota: e.rota, operacoes: 0 });
    const pr = porRota.get(e.rota)!;
    pr.operacoes++;
    somar(pr, v);
  }
  for (const x of semRota) {
    somar(total, { entradas: 0, frete: 0, equipe: x.utilizado ?? 0 });
    if (!porDia.has(x.data)) porDia.set(x.data, zerado());
    somar(porDia.get(x.data)!, { entradas: 0, frete: 0, equipe: x.utilizado ?? 0 });
  }
  return { total, porDia, porRota, custosEquipe, semRota, lancamentos: custosEquipe.length, opsComRomaneio, opsSemFrete, pedidosFusion };
}

// ------------------------------------------------------------------ eficiência (pedido de 01/12/2026)
/**
 * EFICIÊNCIA = pedidos entregues sem nenhum problema ÷ pedidos, nas operações FILTRADAS (fe):
 * (realizadas − NFs com ocorrência no SAC) ÷ pedidos. Ocorrência = entrega parcial, pedido em desacordo,
 * inversão, vale comercial etc. Cada ocorrência é ligada à operação pelo romaneio do Fusion em que a NF saiu.
 * NF com ocorrência que também voltou no dia (base de devoluções) já está fora das realizadas: não desconta 2x.
 * A base é a planilha diária (pedidos/realizadas), e não a contagem do Fusion, porque o Fusion tira do romaneio
 * as NFs que voltam (novembro/2026: 9.688 NFs no Fusion × 9.899 pedidos). Assim a eficiência nunca passa da
 * Pontualidade & Entrega (realizadas ÷ pedidos), que fica ao lado para comparar.
 */
export type OpEficiencia = { e: Entrega; nfs: number; naoEntregues: number; comOcorrencia: number; soOcorrencia: number; perfeitas: number };
type GrupoEficiencia = { chave: string; operacoes: number; nfs: number; naoEntregues: number; comOcorrencia: number; perfeitas: number; eficiencia: number | null; pedidos: number; realizadas: number; pontualidade: number | null };
const cacheEfic = new WeakMap<Entrega[], ReturnType<typeof montarEficiencia>>();
export function calcularEficiencia(c: Contexto) {
  let r = cacheEfic.get(c.fe);
  if (!r) cacheEfic.set(c.fe, (r = montarEficiencia(c)));
  return r;
}
function montarEficiencia(c: Contexto) {
  const fin = new Map((c.financeiro?.operacoes ?? []).map((x) => [`${x.data}|${x.idCarga}`, x]));
  const opPorChave = new Map(c.fe.map((e) => [`${e.data}|${e.idCarga}`, e]));
  const devolvidas = new Set(c.devolucoesTodas.map((x) => `${x.data}|${nfChave(x.nf)}`));
  const todas = c.ocorrencias ?? [];
  const ligadas = todas.filter((o) => o.idCarga && opPorChave.has(`${o.dataRomaneio}|${o.idCarga}`));
  // Sem romaneio achado pela NF: ficam fora da %, contadas à parte (só sem filtro de rota/pessoa não dá para atribuir).
  const semRomaneio = todas.filter((o) => !o.idCarga);
  const nfsPorOp = new Map<string, Set<string>>();
  for (const o of ligadas) {
    const k = `${o.dataRomaneio}|${o.idCarga}`;
    if (!nfsPorOp.has(k)) nfsPorOp.set(k, new Set());
    nfsPorOp.get(k)!.add(o.nf);
  }
  const ops: OpEficiencia[] = c.fe.map((e) => {
    const k = `${e.data}|${e.idCarga}`;
    const f = fin.get(k);
    const nfsOc = [...(nfsPorOp.get(k) ?? [])];
    const soOcorrencia = nfsOc.filter((nf) => !devolvidas.has(`${e.data}|${nf}`)).length;
    return { e, nfs: f?.pedidosFusion ?? 0, naoEntregues: Math.max(0, e.pedidos - e.realizadas), comOcorrencia: nfsOc.length, soOcorrencia, perfeitas: Math.max(0, e.realizadas - soOcorrencia) };
  });
  const agrupar = (lista: OpEficiencia[], chaveDe: (x: OpEficiencia) => string): GrupoEficiencia[] => {
    const m = new Map<string, GrupoEficiencia>();
    for (const x of lista) {
      const k = chaveDe(x);
      if (!m.has(k)) m.set(k, { chave: k, operacoes: 0, nfs: 0, naoEntregues: 0, comOcorrencia: 0, perfeitas: 0, eficiencia: null, pedidos: 0, realizadas: 0, pontualidade: null });
      const g = m.get(k)!;
      g.operacoes++;
      g.nfs += x.nfs;
      g.naoEntregues += x.naoEntregues;
      g.comOcorrencia += x.comOcorrencia;
      g.perfeitas += x.perfeitas;
      g.pedidos += x.e.pedidos;
      g.realizadas += x.e.realizadas;
    }
    for (const g of m.values()) {
      g.eficiencia = g.pedidos ? g.perfeitas / g.pedidos : null;
      g.pontualidade = eficiencia(g.realizadas, g.pedidos);
    }
    return [...m.values()];
  };
  const total = agrupar(ops, () => 'total')[0] ?? { chave: 'total', operacoes: 0, nfs: 0, naoEntregues: 0, comOcorrencia: 0, perfeitas: 0, eficiencia: null, pedidos: 0, realizadas: 0, pontualidade: null };
  const rotaDe = new Map([...opPorChave].map(([k, e]) => [k, e.rota]));
  return {
    ops,
    total,
    rotas: agrupar(ops, (x) => x.e.rota).filter((g) => g.pedidos > 0),
    agrupar,
    ligadas,
    semRomaneio,
    opsSemRomaneio: ops.filter((x) => !x.nfs).length,
    rotaDaOcorrencia: (o: { dataRomaneio: string | null; idCarga: string | null }) => (o.idCarga ? rotaDe.get(`${o.dataRomaneio}|${o.idCarga}`) ?? '' : ''),
    opDaOcorrencia: (o: { dataRomaneio: string | null; idCarga: string | null }) => (o.idCarga ? opPorChave.get(`${o.dataRomaneio}|${o.idCarga}`) : undefined),
  };
}

/**
 * Expansão dos gráficos da aba Qualidade (pedido de 01/12/2026): as NFs com ocorrência de um motivo (com a
 * rota onde apareceram) ou de uma rota (com o motivo). Uma linha por NF; os produtos ficam juntos.
 */
const clienteDe = (o: { cliente: string; clienteCodigo: string }) => o.cliente || (o.clienteCodigo ? `cliente ${o.clienteCodigo}` : '(sem cliente)');
function OcorrenciasDe({ c, motivo, rota, cliente }: { c: Contexto; motivo?: string; rota?: string; cliente?: string }) {
  const r = calcularEficiencia(c);
  const lista = r.ligadas.filter(
    (o) => (motivo === undefined || (o.motivo || '(sem motivo)') === motivo) && (rota === undefined || r.rotaDaOcorrencia(o) === rota) && (cliente === undefined || clienteDe(o) === cliente),
  );
  const porNF = new Map<string, typeof lista>();
  for (const o of lista) {
    const k = `${o.dataRomaneio}|${o.nf}`;
    porNF.set(k, [...(porNF.get(k) ?? []), o]);
  }
  const nfs = [...porNF.values()].sort((a, b) => b[0].data.localeCompare(a[0].data) || a[0].nf.localeCompare(b[0].nf));
  if (!nfs.length) return <div className={s.vazio}>Nenhuma ocorrência no filtro atual.</div>;
  const unicos = (xs: string[]) => [...new Set(xs.filter(Boolean))].join(', ');
  return (
    <table className={s.notasMotivo}>
      <thead>
        <tr>
          <th>Data</th>
          <th>NF</th>
          {cliente === undefined && <th>Cliente</th>}
          {rota === undefined && <th>Rota</th>}
          <th>Romaneio</th>
          <th>Motorista</th>
          {motivo === undefined && <th>Motivo</th>}
          <th>Produtos</th>
          <th data-num>Valor</th>
          <th>Setor · conclusão</th>
        </tr>
      </thead>
      <tbody>
        {nfs.map((l) => {
          const o = l[0];
          const op = r.opDaOcorrencia(o);
          return (
            <tr key={`${o.dataRomaneio}-${o.nf}`}>
              <td>{fmtData(o.data)}</td>
              <td className="mono">{o.nf}</td>
              {cliente === undefined && <td>{o.cliente}</td>}
              {rota === undefined && <td>{op?.rota ?? ''}</td>}
              <td className="mono">{o.dataRomaneio ? `${fmtData(o.dataRomaneio)} · ${o.idCarga}` : ''}</td>
              <td>{op ? rotuloPessoa(op.motorista, op.transportadoras.motorista) : ''}</td>
              {motivo === undefined && <td>{unicos(l.map((x) => x.motivo))}</td>}
              <td style={{ color: 'var(--texto-sec)' }}>{l.map((x) => `${x.quantidade === null ? '' : `${fmtNum(x.quantidade)}× `}${x.produto}`).join(' · ')}</td>
              <td data-num>{fmtMoeda(l.reduce((a, x) => a + (x.valorTotal ?? 0), 0))}</td>
              <td>{unicos(l.map((x) => [x.setor, x.conclusao].filter(Boolean).join(' · ')))}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
const nfsDistintas = (l: { data: string; nf: string }[]) => new Set(l.map((o) => o.nf)).size;
const pp = (v: number) => `${(v * 100).toFixed(1).replace('.', ',')} p.p.`;

const corEf = (v: number) => COR_SEMAFORO[semaforo(v / 100) ?? 'VERMELHO'].cor;
const pctBarra = (v: number) => `${v.toFixed(1).replace('.', ',')}%`;

const colGrupo = (rotulo: string, extra: Coluna<LinhaGrupo>[] = []): Coluna<LinhaGrupo>[] => [
  { rotulo, valor: (l) => l.chave },
  { rotulo: 'Operações', valor: (l) => l.operacoes, num: true },
  ...extra,
  { rotulo: 'Pedidos', valor: (l) => l.pedidos, num: true },
  { rotulo: 'Realizadas', valor: (l) => l.realizadas, num: true },
  { rotulo: 'Cancel.', valor: (l) => l.cancelamento, num: true },
  { rotulo: 'Reent.', valor: (l) => l.reentrega, num: true },
  { rotulo: 'Retornos', valor: (l) => l.retornos, num: true },
  { rotulo: 'Pontualidade & Entrega', valor: (l) => l.eficiencia, render: (l) => fmtPct(l.eficiencia), num: true },
  { rotulo: 'Semáforo', valor: (l) => l.semaforo, render: (l) => <Sinal semaforo={l.semaforo} /> },
];

function T<L>(props: { c: Contexto; linhas: L[]; colunas: Coluna<L>[]; ordemInicial?: { coluna: number; desc: boolean }; buscavel?: boolean; placeholderBusca?: string; porPagina?: number; expandir?: (l: L) => React.ReactNode; ajustada?: boolean }) {
  return (
    <Tabela
      linhas={props.linhas}
      colunas={props.colunas}
      ordemInicial={props.ordemInicial}
      buscavel={props.buscavel}
      placeholderBusca={props.placeholderBusca}
      porPagina={props.porPagina}
      impressao={props.c.impressao}
      limite={props.c.impressao ? props.c.limiteLinhas ?? null : null}
      expandir={props.expandir}
      ajustada={props.ajustada}
    />
  );
}

// ------------------------------------------------------------------ reentregas (ciclo da NF)
const hojeIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

const SITUACAO_VISUAL: Record<SituacaoNF, { Icone: typeof CheckmarkFilled; cor: string }> = {
  entregue: { Icone: CheckmarkFilled, cor: 'var(--verde)' },
  cancelada: { Icone: CloseFilled, cor: 'var(--vermelho)' },
  em_andamento: { Icone: InProgress, cor: 'var(--amarelo)' },
};

/** Selo da situação: ✓ entregue, X cancelada, "em andamento" com ícone de progresso. */
function Situacao({ s: sit, curto, presumida }: { s: SituacaoNF; curto?: boolean; presumida?: boolean }) {
  const v = SITUACAO_VISUAL[sit];
  const rotulo = rotuloSituacao(sit, presumida);
  return (
    <span className={s.situacao} style={{ color: v.cor }} title={presumida ? `${rotulo}: ${AJUDA.presumida}` : rotulo}>
      <v.Icone size={16} />
      {!curto && rotulo}
    </span>
  );
}

/** "Entregue*" = entrega presumida (regra 53): o mesmo cliente recebeu outra NF logo depois. */
const rotuloSituacao = (sit: SituacaoNF, presumida?: boolean) => ROTULO_SITUACAO[sit] + (presumida ? '*' : '');

/** Tentativas de entrega de uma NF, em sequência, com motivo de cada uma. */
/** Linha "Rota · placa · motorista + ajudantes" da saída, igual à das devoluções. */
function EquipeSaida({ x }: { x: SaidaNF }) {
  return (
    <div style={{ color: 'var(--texto-sec)' }}>
      Rota {x.rota || '—'} · {x.veiculo || '—'} · {x.motorista || '—'}
      {x.ajudantes ? ` + ${x.ajudantes}` : ''}
    </div>
  );
}

function Etapas({ ciclo, motivos }: { ciclo: CicloNF; motivos: MotivoCatalogo[] }) {
  const codigo = new Map(motivos.map((m) => [chave(m.descricao), m.codigo]));
  return (
    <div>
      <div style={{ marginBottom: 6, fontSize: 12, color: 'var(--texto-sec)' }}>
        NF <span className="mono">{ciclo.nf}</span> · {ciclo.cliente} · {ciclo.tentativas.length} tentativa(s) · {ciclo.diasEmAberto} dia(s) de operação em aberto
      </div>
      <div className={s.etapas}>
        {ciclo.tentativas.map((t, i) => (
          <Fragment key={`${t.data}-${i}`}>
            {i > 0 && <span className={s.etapaSeta}>→</span>}
            <div className={s.etapa} data-trat={t.tratativa}>
              <strong>
                {i + 1}ª · {fmtData(t.data)} · {t.tratativa}
              </strong>
              <div>
                {codigo.get(chave(t.motivo)) ?? '—'} - {t.motivo}
              </div>
              <div style={{ color: 'var(--texto-sec)' }}>
                Rota {t.rota || '—'} · {t.veiculo || '—'} · {t.motorista || '—'}
                {t.ajudantes ? ` + ${t.ajudantes}` : ''}
              </div>
              {t.observacao && <div style={{ color: 'var(--texto-sec)', marginTop: 2 }}>{t.observacao}</div>}
            </div>
          </Fragment>
        ))}
        {ciclo.entrega && (
          <>
            <span className={s.etapaSeta}>→</span>
            {/* Mesmo padrão do card de reentrega: nº da tentativa, data, situação, romaneio e equipe. */}
            <div className={s.etapa} data-trat="ENTREGUE" style={ciclo.presumida ? { borderStyle: 'dashed' } : undefined}>
              <strong>
                {ciclo.tentativas.length + 1}ª · {fmtData(ciclo.entrega.data)} · ENTREGUE{ciclo.presumida ? '*' : ''}
              </strong>
              {ciclo.presumida ? (
                <div>
                  * Presumida: o mesmo cliente recebeu a NF <span className="mono">{ciclo.entrega.nf}</span>
                  {ciclo.entrega.valor !== undefined ? ` (${fmtMoeda(ciclo.entrega.valor)})` : ''} no romaneio{' '}
                  <span className="mono">{ciclo.entrega.idCarga}</span>; o pedido pode ter sido realocado nela
                </div>
              ) : (
                <div>
                  Romaneio <span className="mono">{ciclo.entrega.idCarga}</span> · não voltou
                </div>
              )}
              <EquipeSaida x={ciclo.entrega} />
            </div>
          </>
        )}
        {ciclo.refaturada && (
          <>
            <span className={s.etapaSeta}>→</span>
            <div className={s.etapa} data-trat="CANCELAR" style={{ borderStyle: 'dashed' }}>
              <strong>
                {fmtData(ciclo.refaturada.data)} · CANCELADA · REFATURADA
              </strong>
              <div>
                O mesmo cliente recebeu a NF <span className="mono">{ciclo.refaturada.nf}</span>
                {ciclo.refaturada.valor !== undefined ? ` (${fmtMoeda(ciclo.refaturada.valor)})` : ''} no romaneio{' '}
                <span className="mono">{ciclo.refaturada.idCarga}</span>: a NF original foi substituída
              </div>
              <EquipeSaida x={ciclo.refaturada} />
            </div>
          </>
        )}
        {ciclo.malhaFina && (
          <>
            <span className={s.etapaSeta}>→</span>
            <div className={s.etapa} data-trat="CANCELAR" style={{ borderStyle: 'dashed' }}>
              <strong>MALHA FINA · CANCELADA</strong>
              <div style={{ color: 'var(--texto-sec)' }}>
                Não reapareceu em nenhum romaneio por mais de {DIAS_MALHA_FINA} dias depois da última devolução
              </div>
            </div>
          </>
        )}
        {ciclo.situacao === 'em_andamento' && (
          <>
            <span className={s.etapaSeta}>→</span>
            <div className={s.etapa} style={{ borderTopColor: 'var(--borda-forte)', borderStyle: 'dashed' }}>
              {ciclo.emRota ? (
                <>
                  <strong>
                    {ciclo.tentativas.length + 1}ª · {fmtData(ciclo.emRota.data)} · EM ROTA
                  </strong>
                  <div>
                    Romaneio <span className="mono">{ciclo.emRota.idCarga}</span> · base de devoluções do dia ainda não chegou
                  </div>
                  <EquipeSaida x={ciclo.emRota} />
                </>
              ) : (
                <>
                  <strong>Aguardando nova saída</strong>
                  <div style={{ color: 'var(--texto-sec)' }}>Ainda não apareceu em nenhum romaneio depois da última devolução</div>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ catálogo
export type Aba = 'resumo' | 'alertas' | 'dia' | 'rotas' | 'transportadoras' | 'eficiencia' | 'equipe' | 'devolucoes' | 'vales' | 'financeiro' | 'registros';

export interface Bloco {
  id: string;
  aba: Aba;
  rotulo: string;
  render: (c: Contexto) => React.ReactNode;
  /** Quando existir e retornar false, o bloco não aparece (ex.: gráficos por dia na visão diária). */
  visivel?: (c: Contexto) => boolean;
}

// ------------------------------------------------------------------ textos dos balões "?"
const AJUDA = {
  eficienciaReal:
    'Pedidos entregues sem nenhum problema ÷ pedidos: (realizadas − NFs com ocorrência na planilha do SAC) ÷ pedidos. Ocorrência = entrega parcial, pedido em desacordo, inversão de produto, vale comercial etc. Cada ocorrência é ligada à rota pelo romaneio do Fusion em que a NF saiu (o mais perto da data da ocorrência, até 10 dias). A NF com ocorrência que também voltou no dia não desconta duas vezes.',
  pontualidadeEntrega: 'Indicador que antes se chamava eficiência: realizadas ÷ pedidos da planilha diária. Mede se o pedido foi entregue, não se foi entregue sem problema.',
  ocorrenciasSac: 'NFs distintas com ao menos uma linha na aba OCORRENCIAS da planilha do SAC (uma linha por produto com problema). Fonte lida pelo robô depois do Fusion.',
  pedidos: 'Soma da coluna PEDIDOS da planilha diária em todas as operações do período.',
  realizadas: 'Soma da coluna REALIZADAS: pedidos entregues no período.',
  operacoes: 'Cada linha da planilha diária: um veículo fazendo uma rota em um dia.',
  eficiencia: 'Realizadas ÷ pedidos, somando o período inteiro (não é a média das porcentagens). Verde a partir de 98%, amarelo de 95% a 98%, vermelho abaixo de 95%.',
  ocorrencias: 'Cancelamentos + reentregas + novas tentativas de reentrega da mesma NF. Cada linha da base de devoluções conta uma vez: uma NF que voltou duas vezes soma 2.',
  ocorrenciasDev:
    'Ocorrências = NFs distintas + novas tentativas. Nova tentativa = cada vez a mais que a mesma NF aparece na base de devoluções no período (voltou de novo, ou foi cancelada depois de uma reentrega). Uma NF que foi para reentrega e depois foi cancelada conta nas duas listas (Reentregas e Cancelamentos), mas é uma NF só.',
  reentregas: 'Linhas da base de devoluções com tratativa REENTREGA no período (cada tentativa conta).',
  cancelamentos: 'Linhas da base de devoluções com tratativa CANCELAR no período.',
  reentregasNfs: 'NFs distintas com reentrega no período. A barra mostra o desfecho de cada uma: em aberto (sem desfecho), cancelada depois, ou entregue (não voltou mais).',
  reentregasAbertas: 'NFs com reentrega que ainda não têm desfecho: não foram canceladas e não há confirmação de entrega.',
  diasAteEntrega: 'Média, entre as NFs entregues, dos dias de operação (seg a sex, sem feriado) da 1ª ocorrência até o dia do romaneio em que a NF saiu e não voltou.',
  diasEntreTentativas: 'Média dos dias de operação entre uma tentativa e a seguinte, com ou sem sucesso. Tentativa = cada devolução e a saída em que a NF foi entregue.',
  naPrimeira: 'Das NFs entregues, quantas foram entregues já na 1ª reentrega (voltaram uma vez só).',
  tentativasPorEntregue: 'Média de tentativas até entregar, contando a entrega original que voltou e a saída que deu certo.',
  vale: 'Vale = documento com código próprio, gerado quando há problema na entrega original, para resolver com reposição, coleta ou troca de item. Sai junto com a rota, além dos pedidos. Fonte: planilha "VALES (ACOMPANHAMENTO)".',
  comSemVale:
    'Operações do período que levaram ao menos um vale (mesma placa no dia) × as que não levaram. Pontualidade & Entrega = só pedidos (realizadas ÷ pedidos); os vales não entram nela (decisão de 23/11/2026). Ao lado, a pontualidade & entrega dos vales e a ponderada de ambos.',
  impactoVales:
    'Diferença entre a pontualidade & entrega oficial (só pedidos) e a ponderada com os vales que saíram com a rota: quanto os vales pesariam. Vale sem STATUS conta como não realizado no dia em que saiu (ele volta em outro dia como nova ida).',
  valeReprogramado: 'Vale sem STATUS (sem retorno no dia) cujo código reaparece em outra aba, em outro dia: voltou para a rota. Decisão de 23/11/2026 com a equipe da planilha.',
  valeDistinto: 'Vales contados pelo CÓDIGO: o mesmo vale que sai em vários dias conta uma vez aqui. Ida = cada dia em que ele aparece na planilha.',
  valeSemOperacao: 'Vales sem operação na planilha diária naquele dia: idas só para resolver vales, ou placa vazia ou diferente. Entram nos totais, com a rota escrita na planilha de vales.',
  eficienciaComVales:
    'Pontualidade & Entrega oficial da rota = só pedidos (realizadas ÷ pedidos); os vales NÃO entram nela (decisão de 23/11/2026, noite). Ponderada = (pedidos realizados + vales realizados) ÷ (pedidos + vales), só para ter ideia do desempenho com os vales: rota que leva muitos vales e realiza bem sobe; a que leva muitos e não realiza cai.',
  finEntradas:
    'Valor das NFs entregues: soma do valor dos pedidos nos romaneios do Fusion, menos as NFs que voltaram no mesmo dia (cancelamento ou reentrega). Quando o pagamento efetivo dos clientes tiver uma fonte, ele entra aqui ao lado.',
  transpCusto:
    'Valor do "CUSTO / FRETE" do Fusion assim que o romaneio sai (primeira leitura do robô). Depois o Fusion muda o valor sozinho; essa volta não entra. A tabela (495 bongo/van, 340 fiorino, R$ 2,00 por km acima de 100 km para quem cobra, 140 Noronha, 160 Barreto/Junior/Marconi/Marcelo, 170 Galdencio por ajudante) só explica o valor e mostra quantos ajudantes foram cobrados.',
  transpConecta: 'Ajudantes da Conecta (marcados CONECTA na planilha ou "EXTRA ... CHAPA" no romaneio) × R$ 130, em todos os veículos, inclusive os da JAE. Não está no valor do Fusion.',
  transpFusion: 'Romaneios em que o Fusion mudou o valor depois da primeira leitura. Vale a primeira leitura; o valor novo fica só para conferência.',
  transpFora: 'Valor que a tabela não explica (caminhão, toco, rota com valor fechado, Wemerson, situações específicas). Vale o valor do Fusion do mesmo jeito.',
  finFrete: '"CUSTO / FRETE" do Relatório Realizado da Carga no Fusion, um valor por romaneio, como estava assim que o romaneio saiu (primeira leitura). Depois o Fusion muda o valor sozinho; essa volta não entra.',
  finEquipe: 'Coluna UTILIZADO da planilha de custos diária (pedágio, estacionamento, abastecimento, descarga etc.). Lançamento sem rota definida entra no total, mas não nas rotas.',
  finLiquido: 'Valor líquido = entradas − custo total (frete do Fusion + custos da equipe). Regra 51.',
  refaturada:
    'NF refaturada (regra 56), exceção para reentrega demorada: a NF está há mais de 5 dias sem sair de novo e o MESMO cliente recebeu, em até 7 dias, uma NF de OUTRO NÚMERO (mesmo valor ou não). Entregue só vale quando a própria NF sai de novo; a NF nova é outra linha, e a antiga conta como cancelada (refaturada).',
  presumida:
    'Entrega presumida (regra 53), exceção para reentrega demorada: a NF está há mais de 5 dias sem sair de novo, mas o MESMO cliente (código do Fusion) recebeu outra NF, que não voltou, até 7 dias corridos depois da última tentativa. Hipótese: acordo com o cliente e pedido realocado na nova NF. Conta como entregue.',
  malhaFina: 'Malha fina das notas inexplicáveis: reentrega que não reapareceu em nenhum romaneio por mais de 30 dias corridos conta como cancelada.',
  opsEnvolvidas: 'Operações com pelo menos uma NF na base de devoluções, ligadas pelo mesmo dia e a mesma placa.',
  valorArriscado: 'Soma do valor de todas as NFs devolvidas no período (reentregas e cancelamentos).',
  motivos: 'Cada barra soma as ocorrências do motivo (reentregas em amarelo, cancelamentos em vermelho). Clique no motivo para ver as notas. Ordenar por Reentregas ou Cancelamentos mostra só aquela parte.',
};

/** Notas (linhas da base de devoluções) de um motivo no período, para a expansão do gráfico por motivo. */
function NotasDoMotivo({ fd, chaveMotivo, serie }: { fd: Devolucao[]; chaveMotivo: string; serie: number }) {
  const trat = serie === 0 ? 'REENTREGA' : serie === 1 ? 'CANCELAR' : null;
  const notas = fd
    .filter((x) => chave(x.motivo) === chaveMotivo && (!trat || (trat === 'CANCELAR' ? x.tratativa === 'CANCELAR' : x.tratativa !== 'CANCELAR')))
    .sort((a, b) => b.data.localeCompare(a.data) || a.nf.localeCompare(b.nf));
  if (!notas.length) return <div className={s.vazio}>Nenhuma nota no filtro atual.</div>;
  return (
    <table className={s.notasMotivo}>
      <thead>
        <tr>
          <th>Data</th>
          <th>NF</th>
          <th>Cliente</th>
          <th>Rota</th>
          <th>Veículo</th>
          <th>Motorista</th>
          <th>Tratativa</th>
          <th data-num>Valor</th>
          <th>Observação</th>
        </tr>
      </thead>
      <tbody>
        {notas.map((x, i) => (
          <tr key={`${x.data}-${x.nf}-${i}`}>
            <td>{fmtData(x.data)}</td>
            <td className="mono">{x.nf}</td>
            <td>{x.cliente}</td>
            <td>{x.rota}</td>
            <td className="mono">{x.veiculo}</td>
            <td>{x.motorista}</td>
            <td data-trat={x.tratativa}>{x.tratativa}</td>
            <td data-num>{fmtMoeda(x.valor)}</td>
            <td style={{ color: 'var(--texto-sec)' }}>{x.observacao}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Porcentagem na cor do semáforo; `destaque` = negrito sobre o fundo da faixa (ex.: pontualidade & entrega ponderada). */
function EfCor({ v, destaque }: { v: number | null | undefined; destaque?: boolean }) {
  if (v === null || v === undefined) return <>—</>;
  const sem = semaforo(v) ?? 'VERMELHO';
  return (
    <span className={destaque ? s.efDestaque : undefined} style={{ color: COR_SEMAFORO[sem].cor, background: destaque ? COR_SEMAFORO[sem].bg : undefined, fontWeight: 600 }}>
      {fmtPct(v)}
    </span>
  );
}

/**
 * Notas que voltaram numa rota (expansão de "Pedidos retornados por rota"): devoluções do mesmo dia e mesma placa
 * de uma operação da rota; se a placa da base estiver vazia ou diferente, vale o nome da rota escrito na base.
 */
function NotasDaRota({ c, rota, serie }: { c: Contexto; rota: string; serie: number }) {
  const ops = c.fe.filter((e) => e.rota === rota);
  const porPlaca = new Set(ops.map((e) => `${e.data}|${placaChave(e.veiculo)}`));
  const dias = new Set(ops.map((e) => e.data));
  const k = chaveRota(rota);
  const trat = serie === 0 ? 'REENTREGA' : serie === 1 ? 'CANCELAR' : null;
  const notas = c.fd
    .filter((x) => porPlaca.has(`${x.data}|${placaChave(x.veiculo)}`) || (dias.has(x.data) && chaveRota(x.rota) === k))
    .filter((x) => !trat || (trat === 'CANCELAR' ? x.tratativa === 'CANCELAR' : x.tratativa !== 'CANCELAR'))
    .sort((a, b) => b.data.localeCompare(a.data) || a.nf.localeCompare(b.nf));
  if (!notas.length) return <div className={s.vazio}>Nenhuma nota desta rota na base de devoluções (a planilha do dia registra o retorno, mas a base não tem a NF).</div>;
  return (
    <table className={s.notasMotivo}>
      <thead>
        <tr>
          <th>Data</th>
          <th>NF</th>
          <th>Cliente</th>
          <th>Veículo</th>
          <th>Motivo</th>
          <th>Tratativa</th>
          <th data-num>Valor</th>
          <th>Observação</th>
        </tr>
      </thead>
      <tbody>
        {notas.map((x, i) => (
          <tr key={`${x.data}-${x.nf}-${i}`}>
            <td>{fmtData(x.data)}</td>
            <td className="mono">{x.nf}</td>
            <td>{x.cliente}</td>
            <td className="mono">{x.veiculo}</td>
            <td>{x.motivo}</td>
            <td data-trat={x.tratativa}>{x.tratativa}</td>
            <td data-num>{fmtMoeda(x.valor)}</td>
            <td style={{ color: 'var(--texto-sec)' }}>{x.observacao}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Pontualidade & Entrega dia a dia de uma rota (expansão de "Recorrência das rotas"), no mesmo eixo do gráfico do Resumo. */
function EficienciaDiasRota({ c, rota }: { c: Contexto; rota: string }) {
  const eixo = eixoTempo(c, false);
  const ops = c.fe.filter((e) => e.rota === rota);
  if (!eixo) return <div className={s.vazio}>Escolha mais de um dia para ver a evolução.</div>;
  const g = new Map(porGrupo(ops, eixo.chave).map((x) => [x.chave, x]));
  const v = eixo.chaves.map((k) => g.get(k));
  return (
    <div style={{ padding: '8px 10px' }}>
      <GraficoLinhaDias
        tipo="eficiencia"
        rotulo={`Pontualidade & Entrega · ${rota}`}
        rotulos={eixo.rotulos}
        valores={v.map((x) => x?.eficiencia ?? null)}
        detalhe={(i) => (v[i] ? `${fmtNum(v[i]!.realizadas)} de ${fmtNum(v[i]!.pedidos)} pedidos` : 'A rota não operou neste dia')}
      />
    </div>
  );
}

/**
 * Valores por setor responsável (24/11/2026): só cancelamentos, ameaçado por reentrega e total ameaçado.
 * Cada NF conta uma vez por coluna (a de maior valor registrado), mesmo com várias tentativas. No total, a NF que foi
 * para reentrega e depois cancelada também conta uma vez só.
 */
function ValoresPorSetor({ fd }: { fd: Devolucao[] }) {
  const m = new Map<string, { canc: Map<string, number>; reent: Map<string, number>; todas: Map<string, number> }>();
  const por = (mapa: Map<string, number>, nf: string, v: number) => mapa.set(nf, Math.max(mapa.get(nf) ?? 0, v));
  for (const x of fd) {
    const k = x.setor || '(sem setor)';
    const l = m.get(k) ?? { canc: new Map(), reent: new Map(), todas: new Map() };
    por(x.tratativa === 'CANCELAR' ? l.canc : l.reent, x.nf, x.valor);
    por(l.todas, x.nf, x.valor);
    m.set(k, l);
  }
  const soma = (mapa: Map<string, number>) => [...mapa.values()].reduce((a, v) => a + v, 0);
  const linhas = [...m].map(([setor, l]) => ({ setor, canc: soma(l.canc), reent: soma(l.reent), total: soma(l.todas) })).sort((a, b) => b.total - a.total);
  if (!linhas.length) return null;
  const t = { canc: linhas.reduce((a, x) => a + x.canc, 0), reent: linhas.reduce((a, x) => a + x.reent, 0), total: linhas.reduce((a, x) => a + x.total, 0) };
  return (
    <div style={{ marginTop: 14 }}>
      <h3 className="rotulo" style={{ marginBottom: 6 }}>Valores por setor</h3>
      <table className={s.notasMotivo}>
        <thead>
          <tr>
            <th>Setor</th>
            <th data-num>Cancelamentos</th>
            <th data-num>Ameaçado por reentrega</th>
            <th data-num>Total ameaçado</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((x) => (
            <tr key={x.setor}>
              <td>{x.setor}</td>
              <td data-num style={{ color: x.canc ? 'var(--vermelho)' : undefined, fontWeight: 600 }}>{fmtMoeda(x.canc)}</td>
              <td data-num style={{ color: x.reent ? 'var(--amarelo)' : undefined, fontWeight: 600 }}>{fmtMoeda(x.reent)}</td>
              <td data-num style={{ fontWeight: 700 }}>{fmtMoeda(x.total)}</td>
            </tr>
          ))}
          <tr>
            <td style={{ fontWeight: 700 }}>Total</td>
            <td data-num style={{ color: 'var(--vermelho)', fontWeight: 700 }}>{fmtMoeda(t.canc)}</td>
            <td data-num style={{ color: 'var(--amarelo)', fontWeight: 700 }}>{fmtMoeda(t.reent)}</td>
            <td data-num style={{ fontWeight: 700 }}>{fmtMoeda(t.total)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Devoluções no tempo (visão mensal): reentregas e cancelamentos por dia ou por semana, à escolha. */
function DevolucoesNoTempo({ c }: { c: Contexto }) {
  const [por, setPor] = useState<'dias' | 'semanas'>('dias');
  const eixo = eixoTempo(c, true);
  if (!eixo) return null;
  const chaveDe = por === 'dias' ? (x: Devolucao) => x.data : (x: Devolucao) => x.semana;
  const chaves = por === 'dias' ? eixo.chaves : [...new Set(eixo.chaves.map((d) => chaveDoPeriodo('semana', d)))].sort();
  const rotulos = por === 'dias' ? eixo.rotulos : chaves.map((k) => FMT_PERIODO.semana(k));
  const conta = (trat: 'REENTREGA' | 'CANCELAR') => {
    const m = new Map<string, number>();
    for (const x of c.fd) if ((trat === 'CANCELAR') === (x.tratativa === 'CANCELAR')) m.set(chaveDe(x), (m.get(chaveDe(x)) ?? 0) + 1);
    return chaves.map((k) => m.get(k) ?? 0);
  };
  return (
    <Painel
      titulo="Devoluções no tempo"
      sub={`${fmtNum(c.fd.length)} devolução(ões) no mês · por ${por === 'dias' ? 'dia' : 'semana'}`}
      acao={
        !c.impressao && (
          <div className={s.ordem} role="group" aria-label="Agrupar por">
            <button aria-pressed={por === 'dias'} onClick={() => setPor('dias')}>
              Dias
            </button>
            <button aria-pressed={por === 'semanas'} onClick={() => setPor('semanas')}>
              Semanas
            </button>
          </div>
        )
      }
    >
      <GraficoDevolucoesTempo rotulos={rotulos} reentregas={conta('REENTREGA')} cancelamentos={conta('CANCELAR')} />
    </Painel>
  );
}

/** Pontualidade & Entrega das rotas no tempo: todas juntas ou uma rota escolhida (pedido de 25/11/2026). */
function EficienciaRotasTempo({ c }: { c: Contexto }) {
  const [rota, setRota] = useState('');
  const eixo = eixoTempo(c, false);
  const rotas = useMemo(() => [...new Set(c.fe.map((e) => e.rota))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [c.fe]);
  if (!eixo) return null;
  const ops = rota ? c.fe.filter((e) => e.rota === rota) : c.fe;
  const g = new Map(porGrupo(ops, eixo.chave).map((x) => [x.chave, x]));
  const v = eixo.chaves.map((k) => g.get(k));
  return (
    <Painel
      titulo="Pontualidade & Entrega das rotas no tempo"
      sub={`${rota || 'Todas as rotas'} · ${v.filter(Boolean).length} de ${eixo.chaves.length} dia(s) com operação · tracejado = passa por dia sem operação`}
      acao={
        !c.impressao && (
          <select className={s.selecaoRota} value={rota} onChange={(e) => setRota(e.target.value)} aria-label="Rota">
            <option value="">Todas as rotas</option>
            {rotas.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        )
      }
    >
      <GraficoLinhaDias
        tipo="eficiencia"
        rotulo={rota || 'Todas as rotas'}
        rotulos={eixo.rotulos}
        valores={v.map((x) => x?.eficiencia ?? null)}
        detalhe={(i) => (v[i] ? `${fmtNum(v[i]!.realizadas)} de ${fmtNum(v[i]!.pedidos)} pedidos · ${v[i]!.operacoes} operação(ões)` : 'Sem operação registrada')}
      />
    </Painel>
  );
}

// ------------------------------------------------------------------ Equipe (revisão de 24/11/2026)
type TipoPessoa = 'motorista' | 'ajudante';
/** Na visão mensal, quem tem MENOS que este número de operações fica fora do gráfico de pontualidade & entrega (amostra irrelevante). */
const MIN_OPERACOES = 3;
const NOME_TIPO: Record<TipoPessoa, string> = { motorista: 'Motorista', ajudante: 'Ajudante' };
const pessoasDe = (c: Contexto, tipo: TipoPessoa) => (tipo === 'motorista' ? d(c.fe).motoristas : d(c.fe).ajudantes);

/** Rotas feitas pela pessoa no período, com a data (expansão de "Número de operações"). */
function RotasDaPessoa({ c, tipo, nome }: { c: Contexto; tipo: TipoPessoa; nome: string }) {
  const ops = operacoesDe({ tipo, nome }, c.fe).sort((a, b) => b.data.localeCompare(a.data) || a.rota.localeCompare(b.rota, 'pt-BR'));
  return (
    <table className={s.notasMotivo}>
      <thead>
        <tr>
          <th>Data</th>
          <th>Rota</th>
          <th>ID</th>
          <th>Veículo</th>
          <th data-num>Pedidos</th>
          <th data-num>Realizadas</th>
          <th data-num>Pontualidade & Entrega</th>
        </tr>
      </thead>
      <tbody>
        {ops.map((o) => (
          <tr key={`${o.data}-${o.idCarga}`}>
            <td>{fmtData(o.data)}</td>
            <td>{o.rota}</td>
            <td className="mono">{o.idCarga}</td>
            <td className="mono">{o.veiculo}</td>
            <td data-num>{fmtNum(o.pedidos)}</td>
            <td data-num>{fmtNum(o.realizadas)}</td>
            <td data-num>
              <EfCor v={o.eficiencia} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Número de operações - Motorista/Ajudante: clique no nome para ver as rotas feitas, com data. Fora da visão de um dia. */
function OperacoesPessoa({ c, tipo }: { c: Contexto; tipo: TipoPessoa }) {
  const l = pessoasDe(c, tipo);
  return (
    <Ranking
      titulo={`Número de operações - ${NOME_TIPO[tipo]}`}
      sub={`Rotas feitas no período${c.impressao ? '' : ' · clique no nome para ver as rotas, com data'}`}
      dados={l.map((m) => [m.chave, m.operacoes])}
      inicial={10}
      impressao={c.impressao}
      expandir={(nome) => <RotasDaPessoa c={c} tipo={tipo} nome={nome} />}
    />
  );
}

/** Pedidos entregues da pessoa, por rota (expansão de "Número de pedidos"). */
function EntreguesPorRota({ c, tipo, nome }: { c: Contexto; tipo: TipoPessoa; nome: string }) {
  const rotas = porGrupo(operacoesDe({ tipo, nome }, c.fe), (e) => e.rota).sort((a, b) => b.realizadas - a.realizadas || a.chave.localeCompare(b.chave, 'pt-BR'));
  return (
    <table className={s.notasMotivo}>
      <thead>
        <tr>
          <th>Rota</th>
          <th data-num>Operações</th>
          <th data-num>Pedidos</th>
          <th data-num>Entregues</th>
          <th data-num>Devoluções</th>
        </tr>
      </thead>
      <tbody>
        {rotas.map((r) => (
          <tr key={r.chave}>
            <td>{r.chave}</td>
            <td data-num>{fmtNum(r.operacoes)}</td>
            <td data-num>{fmtNum(r.pedidos)}</td>
            <td data-num style={{ color: 'var(--verde)', fontWeight: 600 }}>{fmtNum(r.realizadas)}</td>
            <td data-num style={{ color: r.retornos ? 'var(--vermelho)' : undefined, fontWeight: 600 }}>{fmtNum(r.retornos)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Número de pedidos - Motorista/Ajudante. Filtro Total (padrão) / Entregues / Devoluções: no Total, a barra divide
 * entregues (verde) e devoluções (vermelho); nos outros, só a parte escolhida. Clique no nome: entregues por rota.
 */
function PedidosPessoa({ c, tipo }: { c: Contexto; tipo: TipoPessoa }) {
  const l = pessoasDe(c, tipo);
  const ent = l.reduce((a, x) => a + x.realizadas, 0);
  const dev = l.reduce((a, x) => a + x.retornos, 0);
  const pend = l.reduce((a, x) => a + x.pendentes, 0);
  const series = [
    { nome: `Entregues (${fmtNum(ent)})`, cor: 'var(--verde)' },
    { nome: `Devoluções (${fmtNum(dev)})`, cor: 'var(--vermelho)' },
    ...(pend ? [{ nome: `Pendentes (${fmtNum(pend)})`, cor: 'var(--borda-forte)' }] : []),
  ];
  return (
    <RankingEmpilhado
      titulo={`Número de pedidos - ${NOME_TIPO[tipo]}`}
      sub={`${l.length} ${tipo === 'motorista' ? 'motorista(s)' : 'ajudante(s) · operação em dupla conta para os dois'}${c.impressao ? '' : ' · clique no nome para ver os entregues por rota'}`}
      cabecalho={[NOME_TIPO[tipo], 'Pedidos']}
      series={series}
      dados={l.map((x) => ({ rotulo: x.chave, partes: pend ? [x.realizadas, x.retornos, x.pendentes] : [x.realizadas, x.retornos] }))}
      inicial={10}
      impressao={c.impressao}
      filtroSeries={['Entregues', 'Devoluções']}
      rotuloTodas="Total"
      expandir={(x) => <EntreguesPorRota c={c} tipo={tipo} nome={x.rotulo} />}
    />
  );
}

/** Pontualidade & Entrega - Motorista/Ajudante: clique no nome para ver a pontualidade & entrega das operações dia a dia (gráfico de linha). */
function EficienciaPessoa({ c, tipo }: { c: Contexto; tipo: TipoPessoa }) {
  // Visão mensal (24/11/2026): por padrão some quem tem menos de 3 operações no mês (amostra pequena demais); a caixa
  // de seleção mostra todos de novo.
  const [verPoucos, setVerPoucos] = useState(false);
  const mensal = c.visao === 'mes';
  const todos = pessoasDe(c, tipo).filter((m) => m.eficiencia !== null);
  const poucos = todos.filter((m) => m.operacoes < MIN_OPERACOES).length;
  const l = mensal && !verPoucos ? todos.filter((m) => m.operacoes >= MIN_OPERACOES) : todos;
  const ocultos = todos.length - l.length;
  return (
    <Ranking
      titulo={`Pontualidade & Entrega - ${NOME_TIPO[tipo]}`}
      sub={`Cor = semáforo${ocultos ? ` · ${ocultos} com menos de ${MIN_OPERACOES} operações fora da lista` : ''}${c.impressao ? '' : ' · clique no nome para ver a pontualidade & entrega das operações'}`}
      controle={
        mensal && poucos > 0 ? (
          <label className={s.caixaFiltro} title={`Pessoas com menos de ${MIN_OPERACOES} operações no mês têm amostra pequena demais para a pontualidade & entrega`}>
            <input type="checkbox" checked={verPoucos} onChange={(e) => setVerPoucos(e.target.checked)} />
            Mostrar quem tem menos de {MIN_OPERACOES} operações ({poucos})
          </label>
        ) : undefined
      }
      dados={l.map((m) => [m.chave, m.eficiencia! * 100])}
      formatar={pctBarra}
      cor={corEf}
      max={100}
      ordemPadrao="asc"
      inicial={10}
      impressao={c.impressao}
      expandir={(nome) => <EficienciaDiasPessoa c={c} tipo={tipo} nome={nome} />}
    />
  );
}

function EficienciaDiasPessoa({ c, tipo, nome }: { c: Contexto; tipo: TipoPessoa; nome: string }) {
  const ops = operacoesDe({ tipo, nome }, c.fe);
  const eixo = eixoTempo(c, false);
  // Um dia só: sem série no tempo; mostra as operações do dia com a pontualidade & entrega de cada uma.
  if (!eixo) return <RotasDaPessoa c={c} tipo={tipo} nome={nome} />;
  const g = new Map(porGrupo(ops, eixo.chave).map((x) => [x.chave, x]));
  const v = eixo.chaves.map((k) => g.get(k));
  return (
    <div style={{ padding: '8px 10px' }}>
      <GraficoLinhaDias
        tipo="eficiencia"
        rotulo={`Pontualidade & Entrega · ${nome}`}
        rotulos={eixo.rotulos}
        valores={v.map((x) => x?.eficiencia ?? null)}
        detalhe={(i) => (v[i] ? `${fmtNum(v[i]!.realizadas)} de ${fmtNum(v[i]!.pedidos)} pedidos · ${v[i]!.operacoes} operação(ões)` : 'Não trabalhou neste dia')}
      />
    </div>
  );
}

// ------------------------------------------------------------------ Resumo: rotas (remodelado em 23/11/2026)
type ColunaRota = 'eficiencia' | 'pedidos' | 'realizadas' | 'retornos';
const COLUNAS_ROTA: { id: ColunaRota; rotulo: string }[] = [
  { id: 'eficiencia', rotulo: 'Pontualidade & Entrega' },
  { id: 'pedidos', rotulo: 'NFs' },
  { id: 'realizadas', rotulo: 'Entregues' },
  { id: 'retornos', rotulo: 'Ocorrências' },
];

/**
 * B · Pontualidade & Entrega por rota com NFs, entregues e ocorrências na mesma linha (substitui o segundo gráfico, "Pedidos por
 * rota"). Ordenável por qualquer coluna (clique no título; clicar de novo inverte). Clique na rota abre o detalhe.
 */
function RankingRotas({ c }: { c: Contexto }) {
  const [col, setCol] = useState<ColunaRota>('eficiencia');
  const [asc, setAsc] = useState(true);
  const [todas, setTodas] = useState(false);
  const rotas = d(c.fe).rotas.filter((r) => r.eficiencia !== null);
  const valor = (r: LinhaGrupo, k: ColunaRota) => (k === 'eficiencia' ? (r.eficiencia ?? 0) : r[k]);
  const ordenadas = [...rotas].sort((a, b) => (asc ? valor(a, col) - valor(b, col) : valor(b, col) - valor(a, col)) || a.chave.localeCompare(b.chave, 'pt-BR'));
  const INICIAL = 15;
  const visiveis = c.impressao || todas ? ordenadas : ordenadas.slice(0, INICIAL);
  const ordenar = (k: ColunaRota) => {
    if (k === col) setAsc(!asc);
    else {
      setCol(k);
      setAsc(k === 'eficiencia'); // pontualidade & entrega: piores primeiro; números: maiores primeiro
    }
  };
  const t = d(c.fe).total;
  return (
    <Painel
      titulo="Pontualidade & Entrega por rota"
      sub={`${rotas.length} rota(s) · ${fmtNum(t.pedidos)} NFs · cor = semáforo${c.impressao ? '' : ' · clique no título da coluna para ordenar e na rota para ver o detalhe'}`}
      ajuda={AJUDA.eficiencia}
    >
      <div className={s.rotasTabela} data-quebra>
        <div className={s.rotasCab}>
          <span>Rota</span>
          {COLUNAS_ROTA.map((x) =>
            c.impressao ? (
              <span key={x.id} data-col={x.id}>
                {x.rotulo}
              </span>
            ) : (
              <button key={x.id} type="button" data-col={x.id} data-ativo={col === x.id || undefined} onClick={() => ordenar(x.id)} title={`Ordenar por ${x.rotulo.toLowerCase()}`}>
                {x.rotulo} {col === x.id ? (asc ? '↑' : '↓') : ''}
              </button>
            ),
          )}
        </div>
        {visiveis.map((r) => {
          const cor = corEf((r.eficiencia ?? 0) * 100);
          return (
            <div key={r.chave} className={s.rotasLinha}>
              {c.abrirDetalhe ? (
                <button type="button" className={s.rotasNome} onClick={() => c.abrirDetalhe!({ tipo: 'rota', nome: r.chave })} title={`${r.chave} · ver as operações`}>
                  {r.chave}
                </button>
              ) : (
                <span className={s.rotasNome} title={r.chave}>
                  {r.chave}
                </span>
              )}
              <span className={s.rotasEf}>
                <span className={s.barraTrilho}>
                  <span className={s.barraPreench} style={{ display: 'block', width: `${Math.max(0, Math.min(100, (r.eficiencia ?? 0) * 100))}%`, background: cor }} />
                </span>
                <strong style={{ color: cor }}>{fmtPct(r.eficiencia)}</strong>
              </span>
              <span data-num>{fmtNum(r.pedidos)}</span>
              <span data-num>{fmtNum(r.realizadas)}</span>
              <span data-num data-zero={!r.retornos || undefined}>
                {fmtNum(r.retornos)}
              </span>
            </div>
          );
        })}
      </div>
      {!c.impressao && ordenadas.length > INICIAL && (
        <button className={s.expandir} onClick={() => setTodas(!todas)}>
          {todas ? 'Recolher' : `Ver todas (${ordenadas.length})`}
        </button>
      )}
      {/* Contador por faixa, discreto (substitui o quadro de rotas, que repetia este gráfico). */}
      <p className={s.rotasContador}>
        {(['VERDE', 'AMARELO', 'VERMELHO'] as Semaforo[]).map((x) => (
          <span key={x}>
            <i style={{ background: COR_SEMAFORO[x].cor }} />
            {rotas.filter((r) => r.semaforo === x).length} {{ VERDE: 'com 98% ou mais', AMARELO: 'entre 95% e 97,99%', VERMELHO: 'abaixo de 95%' }[x]}
          </span>
        ))}
      </p>
    </Painel>
  );
}

/**
 * D · Pontualidade & Entrega por rota em quadro compacto: uma célula por rota (nome + %), na cor do semáforo, piores primeiro.
 * Ocupa poucas linhas mesmo com 30+ rotas; no topo, quantas rotas em cada faixa.
 */
function MapaRotas({ c }: { c: Contexto }) {
  const rotas = d(c.fe)
    .rotas.filter((r) => r.eficiencia !== null)
    .sort((a, b) => a.eficiencia! - b.eficiencia! || a.chave.localeCompare(b.chave, 'pt-BR'));
  const n = (x: Semaforo) => rotas.filter((r) => r.semaforo === x).length;
  const FAIXA: Record<Semaforo, string> = { VERDE: '≥ 98%', AMARELO: '95% a 97,99%', VERMELHO: '< 95%' };
  return (
    <Painel
      titulo="Pontualidade & Entrega por rota (quadro)"
      sub={
        <span className={s.mapaFaixas}>
          {(['VERDE', 'AMARELO', 'VERMELHO'] as Semaforo[]).map((x) => (
            <span key={x} style={{ color: COR_SEMAFORO[x].cor }}>
              <strong>{n(x)}</strong> {FAIXA[x]}
            </span>
          ))}
          <span>· piores primeiro</span>
        </span>
      }
    >
      {!rotas.length && <div className={s.vazio}>Sem rotas no filtro atual.</div>}
      <div className={s.mapaRotas}>
        {rotas.map((r) => {
          const cor = COR_SEMAFORO[r.semaforo ?? 'VERMELHO'];
          const conteudo = (
            <>
              <span className={s.mapaNome}>{r.chave}</span>
              <strong style={{ color: cor.cor }}>{fmtPct(r.eficiencia)}</strong>
            </>
          );
          const estilo = { borderLeftColor: cor.cor, background: cor.bg };
          const dica = `${r.chave}: ${fmtNum(r.realizadas)} de ${fmtNum(r.pedidos)} · ${fmtNum(r.retornos)} ocorrência(s)`;
          return c.abrirDetalhe ? (
            <button key={r.chave} type="button" className={s.mapaCel} style={estilo} onClick={() => c.abrirDetalhe!({ tipo: 'rota', nome: r.chave })} title={dica}>
              {conteudo}
            </button>
          ) : (
            <div key={r.chave} className={s.mapaCel} style={estilo} title={dica}>
              {conteudo}
            </div>
          );
        })}
      </div>
    </Painel>
  );
}

/**
 * Registros de devoluções (último quadro da aba Devoluções). `ajustada`: cópia no Resumo diário (25/11/2026),
 * com as colunas cabendo na largura do quadro (texto quebra em linhas, sem rolagem para o lado).
 */
function RegistrosDevolucoes({ c, ajustada }: { c: Contexto; ajustada?: boolean }) {
  const ciclos = ciclosNF(c.devolucoesTodas, hojeIso(), { saidas: c.saidasNF, ultimaDataDevolucoes: c.ultimaDataDevolucoes });
  const codigo = new Map(c.motivos.map((m) => [chave(m.descricao), m.codigo]));
  const idMotivo = (m: string) => `${codigo.get(chave(m)) ?? '—'} - ${m}`;
  // Cancelamento recebe X automaticamente; reentrega segue a situação do ciclo da NF.
  const sit = (x: Devolucao): SituacaoNF => (x.tratativa === 'CANCELAR' ? 'cancelada' : ciclos.get(x.nf)?.situacao ?? 'em_andamento');
  return (
    <Painel titulo="Registros de devoluções" sub={`${c.fd.length} registro(s)${c.impressao ? '' : ' · a seta à esquerda mostra as tentativas da NF'}`}>
      <T
        c={c}
        linhas={c.fd}
        buscavel
        placeholderBusca="Buscar cliente, NF, rota, motivo..."
        ordemInicial={{ coluna: 0, desc: true }}
        ajustada={ajustada}
        colunas={[
          { rotulo: 'Data', valor: (x) => x.data, render: (x) => fmtData(x.data), largura: '84px' },
          { rotulo: 'NF', valor: (x) => x.nf, mono: true, largura: '72px' },
          { rotulo: 'Cliente', valor: (x) => x.cliente },
          { rotulo: 'Rota', valor: (x) => x.rota, largura: '64px' },
          { rotulo: 'ID - Motivo', valor: (x) => idMotivo(x.motivo) },
          { rotulo: 'Setor', valor: (x) => x.setor, largura: '96px' },
          { rotulo: 'Tratativa', valor: (x) => x.tratativa, largura: '96px' },
          { rotulo: 'Entregue', valor: (x) => ROTULO_SITUACAO[sit(x)], render: (x) => <Situacao s={sit(x)} curto />, largura: '96px' },
          { rotulo: 'Valor NF', valor: (x) => x.valor, render: (x) => fmtMoeda(x.valor), num: true, largura: '96px' },
          { rotulo: 'Observação', valor: (x) => x.observacao },
        ]}
        expandir={(x) => (ciclos.get(x.nf) ? <Etapas ciclo={ciclos.get(x.nf)!} motivos={c.motivos} /> : null)}
      />
    </Painel>
  );
}

const B: Bloco[] = [
  // ============================== RESUMO
  {
    id: 'resumo.kpis', aba: 'resumo', rotulo: 'Indicadores principais',
    render: ({ fe, fd }) => {
      const t = d(fe).total;
      const dev = resumoDevolucoes(fd);
      const ocorrencias = dev.total; // cada tentativa é uma ocorrência
      const pctNF = (n: number) => (t.pedidos ? `${fmtPct(n / t.pedidos)} do total de NF` : '—');
      const nDias = new Set(fe.map((e) => e.data)).size;
      // Ordem e nomes definidos em 23/11/2026 (Resumo compartilhado diariamente): NF no lugar de pedido, Rotas no lugar de operações.
      return (
        <Kpis>
          <Kpi rotulo="Total de NF" ajuda={AJUDA.pedidos} valor={fmtNum(t.pedidos)} contexto={nDias > 1 ? `${nDias} dias` : 'NFs que saíram para entrega'} />
          <Kpi rotulo="NFs entregues" ajuda={AJUDA.realizadas} valor={fmtNum(t.realizadas)} contexto={pctNF(t.realizadas)} />
          <Kpi rotulo="Pontualidade & Entrega" ajuda={AJUDA.eficiencia} eficiencia valor={fmtPct(t.eficiencia)} semaforo={t.semaforo} contexto={t.semaforo ? <Sinal semaforo={t.semaforo} /> : '—'} />
          {/* Excel: reentregas/cancelamentos do painel = NFs da base de devoluções por tratativa (REGRAS §3.1) */}
          <Kpi rotulo="Ocorrências" ajuda={AJUDA.ocorrencias} valor={fmtNum(ocorrencias)} contexto={pctNF(ocorrencias)} />
          <Kpi rotulo="Reentregas" ajuda={AJUDA.reentregas} valor={fmtNum(dev.reentregas)} contexto={pctNF(dev.reentregas)} />
          <Kpi rotulo="Cancelamentos" ajuda={AJUDA.cancelamentos} valor={fmtNum(dev.cancelamentos)} contexto={pctNF(dev.cancelamentos)} />
          <Kpi rotulo="Rotas" ajuda={AJUDA.operacoes} valor={fmtNum(t.operacoes)} contexto={nDias > 1 ? `${new Set(fe.map((e) => e.rota)).size} rotas distintas` : 'veículos em rota no dia'} />
        </Kpis>
      );
    },
  },
  {
    id: 'resumo.semaforoDia', aba: 'resumo', rotulo: 'Pontualidade & Entrega por dia (semáforo, semanal/mensal)',
    // Só nas visões semanal e mensal (na diária seria um dia só).
    visivel: (c) => c.visao !== 'dia' || chavesPeriodo(c.periodo).length > 1,
    render: ({ fe, visao, periodo }) => {
      // Cada DIA conta uma vez, pela pontualidade & entrega total do dia (todas as rotas somadas).
      const dias = porGrupo(fe, (e) => e.data).filter((g) => g.semaforo);
      const n = (x: Semaforo) => dias.filter((g) => g.semaforo === x).length;
      const quando = quandoPeriodo(visao, periodo);
      return (
        <div>
          <div className={s.tituloFaixa}>
            <h2>Pontualidade & Entrega por dia {quando}</h2>
            <p>Quantos dos {dias.length} dias de operação ficaram em cada faixa. Pontualidade & Entrega do dia = pedidos realizados ÷ pedidos do dia, todas as rotas somadas.</p>
          </div>
          <div className={s.semaforos}>
            {(['VERDE', 'AMARELO', 'VERMELHO'] as Semaforo[]).map((x) => (
              <div key={x} className={s.semaforoCel} style={{ borderLeftColor: COR_SEMAFORO[x].cor, background: COR_SEMAFORO[x].bg }}>
                <span className={s.semaforoNum} style={{ color: COR_SEMAFORO[x].cor }}>{n(x)}</span>
                <span>
                  <Sinal semaforo={x} />
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--texto-sec)' }}>
                    {{ VERDE: 'dia(s) com pontualidade & entrega ≥ 98%', AMARELO: 'dia(s) entre 95% e 97,99%', VERMELHO: 'dia(s) abaixo de 95%' }[x]}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    },
  },
  {
    id: 'resumo.semaforo', aba: 'resumo', rotulo: 'Pontualidade & Entrega por rota (quadro compacto)',
    render: (c) => <MapaRotas c={c} />,
  },
  {
    id: 'resumo.semaforoFaixas', aba: 'resumo', rotulo: 'Pontualidade & Entrega por rota (contagem por faixa)',
    render: ({ fe, visao, periodo }) => {
      // Conta ROTAS pela pontualidade & entrega consolidada no período (dia, semana ou mês).
      const rotas = d(fe).rotas.filter((r) => r.semaforo);
      const n = (x: Semaforo) => rotas.filter((r) => r.semaforo === x).length;
      const quando = quandoPeriodo(visao, periodo);
      return (
        <div>
          <div className={s.tituloFaixa}>
            <h2>Pontualidade & Entrega por rota {quando}</h2>
            <p>
              Quantas das {rotas.length} rotas ficaram em cada faixa. Pontualidade & Entrega = pedidos realizados ÷ pedidos da rota{chavesPeriodo(periodo).length && (visao !== 'dia' || chavesPeriodo(periodo).length > 1) ? ', somando todos os dias do período' : ''}.
            </p>
          </div>
          <div className={s.semaforos}>
            {(['VERDE', 'AMARELO', 'VERMELHO'] as Semaforo[]).map((x) => (
              <div key={x} className={s.semaforoCel} style={{ borderLeftColor: COR_SEMAFORO[x].cor, background: COR_SEMAFORO[x].bg }}>
                <span className={s.semaforoNum} style={{ color: COR_SEMAFORO[x].cor }}>{n(x)}</span>
                <span>
                  <Sinal semaforo={x} />
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--texto-sec)' }}>
                    {{ VERDE: 'rota(s) com pontualidade & entrega ≥ 98%', AMARELO: 'rota(s) entre 95% e 97,99%', VERMELHO: 'rota(s) abaixo de 95%' }[x]}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    },
  },
  {
    id: 'resumo.eficienciaDia', aba: 'resumo', rotulo: 'Pontualidade & Entrega por dia (semanal / mensal)',
    visivel: (c) => eixoTempo(c, false) !== null,
    render: (c) => {
      const eixo = eixoTempo(c, false)!;
      const g = new Map(porGrupo(c.fe, eixo.chave).map((x) => [x.chave, x]));
      const v = eixo.chaves.map((k) => g.get(k));
      return (
        <Painel titulo="Pontualidade & Entrega por dia" sub={`${v.filter(Boolean).length} de ${eixo.chaves.length} dia(s) com operação · tracejado = passa por dia sem operação`}>
          <GraficoLinhaDias
            tipo="eficiencia"
            rotulo="Pontualidade & Entrega"
            rotulos={eixo.rotulos}
            valores={v.map((x) => x?.eficiencia ?? null)}
            detalhe={(i) => (v[i] ? `${fmtNum(v[i]!.realizadas)} de ${fmtNum(v[i]!.pedidos)} pedidos` : 'Sem operação registrada')}
          />
        </Painel>
      );
    },
  },
  {
    id: 'resumo.pedidosDia', aba: 'resumo', rotulo: 'Pedidos por dia (semanal / mensal)',
    visivel: (c) => eixoTempo(c, false) !== null,
    render: (c) => {
      const eixo = eixoTempo(c, false)!;
      const g = new Map(porGrupo(c.fe, eixo.chave).map((x) => [x.chave, x]));
      const v = eixo.chaves.map((k) => g.get(k));
      const comDados = v.filter(Boolean);
      const media = comDados.length ? comDados.reduce((a, x) => a + x!.pedidos, 0) / comDados.length : 0;
      return (
        <Painel titulo="Pedidos por dia" sub={comDados.length ? `Média de ${fmtNum(Math.round(media))} pedidos por dia com operação` : 'Sem operações no período'}>
          <GraficoLinhaDias
            tipo="numero"
            rotulo="Pedidos"
            teto={1000}
            rotulos={eixo.rotulos}
            valores={v.map((x) => x?.pedidos ?? null)}
            detalhe={(i) => (v[i] ? `${v[i]!.operacoes} operação(ões) · pontualidade & entrega ${fmtPct(v[i]!.eficiencia)}` : 'Sem operação registrada')}
          />
        </Painel>
      );
    },
  },
  {
    id: 'resumo.eficienciaRota', aba: 'resumo', rotulo: 'Pontualidade & Entrega por rota (com NFs, entregues e ocorrências)',
    render: (c) => <RankingRotas c={c} />,
  },
  {
    id: 'resumo.eficienciaRotaSimples', aba: 'resumo', rotulo: 'Pontualidade & Entrega por rota (barras)',
    render: (c) => {
      const rotas = d(c.fe).rotas.filter((r) => r.eficiencia !== null);
      return (
        <Ranking
          titulo="Pontualidade & Entrega por rota"
          sub={`${rotas.length} rota(s) · cor = semáforo · depois da %: ocorrências (cancelamentos + reentregas) e pedidos da rota`}
          extra={(rota) => {
            const r = rotas.find((x) => x.chave === rota)!;
            return `${fmtNum(r.retornos)} ocorr. · ${fmtNum(r.pedidos)} ped.`;
          }}
          dados={rotas.map((r) => [r.chave, r.eficiencia! * 100])}
          formatar={pctBarra}
          cor={corEf}
          max={100}
          ordemPadrao="asc"
          impressao={c.impressao}
        />
      );
    },
  },
  {
    id: 'resumo.pedidosRota', aba: 'resumo', rotulo: 'Pedidos por rota',
    render: (c) => {
      const rotas = d(c.fe).rotas;
      return (
        <Ranking
          titulo="Pedidos por rota"
          sub={`${rotas.length} rota(s) · ${fmtNum(rotas.reduce((a, r) => a + r.pedidos, 0))} pedidos`}
          dados={rotas.map((r) => [r.chave, r.pedidos])}
          ordemPadrao="desc"
          impressao={c.impressao}
        />
      );
    },
  },
  {
    id: 'resumo.retornos', aba: 'resumo', rotulo: 'Retornos por motivo',
    render: (c) => {
      const dev = resumoDevolucoes(c.fd);
      // Todos os motivos possíveis do catálogo (com zero), mais algum que esteja fora dele.
      // Cada barra é dividida em reentregas + cancelamentos (cada tentativa conta).
      const cont = new Map<string, [number, number]>();
      for (const x of c.fd) {
        const k = chave(x.motivo);
        const v = cont.get(k) ?? [0, 0];
        if (x.tratativa === 'CANCELAR') v[1]++;
        else v[0]++;
        cont.set(k, v);
      }
      const vistos = new Set<string>();
      const dados = c.motivos.map((m) => {
        vistos.add(chave(m.descricao));
        return { rotulo: `${m.codigo ?? '—'} - ${m.descricao}`, chave: chave(m.descricao), partes: cont.get(chave(m.descricao)) ?? [0, 0] };
      });
      for (const x of c.fd) {
        const k = chave(x.motivo);
        if (!vistos.has(k)) {
          vistos.add(k);
          dados.push({ rotulo: `— - ${x.motivo || '(sem motivo)'}`, chave: k, partes: cont.get(k) ?? [0, 0] });
        }
      }
      const comOcorrencia = dados.filter((x) => x.partes[0] + x.partes[1] > 0).length;
      // Setor responsável: o do catálogo de motivos; para motivo fora do catálogo, o da própria nota.
      const setor = new Map(c.motivos.map((m) => [chave(m.descricao), m.setor]));
      for (const x of c.fd) if (!setor.get(chave(x.motivo)) && x.setor) setor.set(chave(x.motivo), x.setor);
      return (
        <RankingEmpilhado
          titulo="Retornos por motivo"
          sub={`${dev.total} ocorrência(s) em ${comOcorrencia} motivo(s)${c.impressao ? '' : ' · "Ver todos" inclui motivos sem ocorrência'}`}
          cabecalho={['ID - Motivo', 'Ocorrências']}
          cabecalhoExtra="Setor responsável"
          extra={(x) => setor.get(x.chave ?? '') || '—'}
          series={[
            { nome: `Reentregas (${dev.reentregas})`, cor: 'var(--amarelo)' },
            { nome: `Cancelamentos (${dev.cancelamentos})`, cor: 'var(--vermelho)' },
          ]}
          dados={dados}
          inicial={Math.max(1, Math.min(10, comOcorrencia))}
          impressao={c.impressao}
          textoZerados={(n) => `Demais ${n} IDs sem ocorrência no período.`}
          expandir={(x, serie) => <NotasDoMotivo fd={c.fd} chaveMotivo={x.chave ?? ''} serie={serie} />}
        />
      );
    },
  },
  {
    id: 'resumo.ocorrencias', aba: 'resumo', rotulo: 'Registros de devoluções (visão diária)',
    // Cópia do último quadro da aba Devoluções, só na visão diária, com as colunas cabendo no quadro.
    visivel: (c) => c.visao === 'dia' && chavesPeriodo(c.periodo).length === 1,
    render: (c) => <RegistrosDevolucoes c={c} ajustada />,
  },
  {
    // Valores | vales num quadro só (mesma altura), com uma linha fina dividindo os grupos.
    id: 'resumo.financeiro', aba: 'resumo', rotulo: 'Valores (entrada e custo/frete) e vales',
    render: (c) => {
      const t = calcularFinanceiro(c).total;
      const v = calcularVales(c);
      const ef = v.total ? v.sim / v.total : null;
      return (
        <div className={s.kpisDivididos}>
          <Kpi uniforme rotulo="Valor de entrada" ajuda={AJUDA.finEntradas} valor={fmtMoeda(t.entradas)} cor="var(--verde)" contexto="valor das NFs entregues" />
          <Kpi
            uniforme
            rotulo="Custo / frete"
            ajuda="Frete do Fusion (CUSTO / FRETE de cada romaneio) + custos da planilha de custos diária (pedágio, estacionamento etc.). Regra 51."
            valor={fmtMoeda(t.custo)}
            cor="var(--vermelho)"
            contexto={`Fusion ${fmtMoeda(t.frete)} + planilha ${fmtMoeda(t.equipe)}${t.entradas ? ` · ${fmtPct(t.custo / t.entradas)} da entrada` : ''}`}
          />
          <span className={s.kpiDivisor} aria-hidden />
          <Kpi rotulo="Vales" ajuda={AJUDA.vale} valor={fmtNum(v.total)} contexto={v.total ? `${fmtNum(v.nao)} não realizado(s) · ${fmtNum(v.total - v.sim - v.nao)} sem retorno` : 'nenhum vale no período'} />
          <Kpi rotulo="Vales realizados" valor={fmtNum(v.sim)} contexto="STATUS SIM na planilha de vales" />
          <Kpi
            rotulo="Pontualidade & Entrega dos vales"
            ajuda="Vales realizados ÷ vales do período. Vale sem STATUS conta como não realizado no dia em que saiu."
            eficiencia
            valor={ef === null ? '—' : fmtPct(ef)}
            semaforo={ef === null ? null : semaforo(ef)}
            contexto={ef === null ? '—' : <Sinal semaforo={semaforo(ef)!} />}
          />
        </div>
      );
    },
  },
  {
    id: 'resumo.vales', aba: 'resumo', rotulo: 'Vales (total, realizados e pontualidade & entrega)',
    render: (c) => {
      const v = calcularVales(c);
      const ef = v.total ? v.sim / v.total : null;
      return (
        <Kpis>
          <Kpi rotulo="Vales" ajuda={AJUDA.vale} valor={fmtNum(v.total)} contexto={v.total ? `${fmtNum(v.nao)} não realizado(s) · ${fmtNum(v.total - v.sim - v.nao)} sem retorno` : 'nenhum vale no período'} />
          <Kpi rotulo="Vales realizados" valor={fmtNum(v.sim)} contexto="STATUS SIM na planilha de vales" />
          <Kpi
            rotulo="Pontualidade & Entrega dos vales"
            ajuda="Vales realizados ÷ vales do período. Vale sem STATUS conta como não realizado no dia em que saiu."
            eficiencia
            valor={ef === null ? '—' : fmtPct(ef)}
            semaforo={ef === null ? null : semaforo(ef)}
            contexto={ef === null ? '—' : <Sinal semaforo={semaforo(ef)!} />}
          />
        </Kpis>
      );
    },
  },
  {
    // Aba própria desde 24/11/2026 (saiu do Resumo); a nova versão dos alertas será definida pelo usuário.
    id: 'alertas.operacionais', aba: 'alertas', rotulo: 'Feed de alertas operacionais',
    // Feed (pedido de 24/11/2026): cada alerta num quadro, com nível e tags de tema; geração em FeedAlertas.tsx.
    render: (c) => <FeedAlertas c={c} fin={calcularFinanceiro(c)} vales={calcularVales(c)} impacto={impactoVales(c)} />,
  },

  // ============================== POR DIA
  {
    id: 'dia.evolucao', aba: 'dia', rotulo: 'Evolução diária',
    render: ({ fe }) => {
      const dias = d(fe).dias;
      return (
        <Painel titulo="Evolução diária" sub="Pedidos × Realizadas">
          <GraficoPedidosRealizadas rotulos={dias.map((x) => fmtData(x.chave))} pedidos={dias.map((x) => x.pedidos)} realizadas={dias.map((x) => x.realizadas)} />
        </Painel>
      );
    },
  },
  {
    id: 'dia.tabela', aba: 'dia', rotulo: 'Tabela por dia',
    render: (c) => {
      const dias = d(c.fe).dias;
      const rotasDia = (k: string) => new Set(c.fe.filter((e) => e.data === k).map((e) => e.rota)).size;
      return (
        <Painel titulo="Resumo por dia" sub={`${dias.length} dia(s)`}>
          <T c={c} linhas={dias} ordemInicial={{ coluna: 0, desc: true }} colunas={[
            {
              rotulo: 'Data',
              valor: (x) => x.chave,
              render: (x) =>
                c.irParaDia ? (
                  <button type="button" className={s.linkDia} onClick={() => c.irParaDia!(x.chave)} title="Abrir o resumo deste dia">
                    {fmtData(x.chave)}
                  </button>
                ) : (
                  fmtData(x.chave)
                ),
            },
            { rotulo: 'Rotas', valor: (x) => rotasDia(x.chave), num: true },
            { rotulo: 'Pedidos', valor: (x) => x.pedidos, num: true },
            { rotulo: 'Realizadas', valor: (x) => x.realizadas, num: true },
            { rotulo: 'Retornos', valor: (x) => x.retornos, num: true },
            { rotulo: 'Pontualidade & Entrega', valor: (x) => x.eficiencia, render: (x) => fmtPct(x.eficiencia), num: true },
            { rotulo: 'Semáforo', valor: (x) => x.semaforo, render: (x) => <Sinal semaforo={x.semaforo} /> },
            { rotulo: 'Verde', valor: (x) => x.verde, num: true },
            { rotulo: 'Amarelo', valor: (x) => x.amarelo, num: true },
            { rotulo: 'Vermelho', valor: (x) => x.vermelho, num: true },
          ]} />
        </Painel>
      );
    },
  },

  // ============================== ROTAS
  {
    id: 'rotas.kpis', aba: 'rotas', rotulo: 'Indicadores de rotas',
    render: ({ fe }) => {
      // Ordem definida na revisão de 24/11/2026. Linha 1: números; linha 2: rotas em destaque.
      const rotas = d(fe).rotas;
      const t = d(fe).total;
      const variosDias = new Set(fe.map((e) => e.data)).size > 1;
      // Maior volume em UMA operação e maior volume ACUMULADO pelo título da rota.
      const topOp = [...fe].sort((a, b) => b.pedidos - a.pedidos)[0];
      const topRota = [...rotas].sort((a, b) => b.pedidos - a.pedidos)[0];
      // Pior e melhor pontualidade & entrega acumulada; empate: a que tem mais pedidos.
      const comEf = rotas.filter((r) => r.eficiencia !== null);
      const pior = [...comEf].sort((a, b) => a.eficiencia! - b.eficiencia! || b.pedidos - a.pedidos)[0];
      const melhor = [...comEf].sort((a, b) => b.eficiencia! - a.eficiencia! || b.pedidos - a.pedidos)[0];
      // Pedidos retornados = cancelamentos + reentregas das operações (BASE_DIARIA).
      const opsComRetorno = fe.filter((e) => e.retornos > 0).length;
      const abaixo = rotas.filter((r) => r.eficiencia !== null && r.eficiencia < LIMITE_ATENCAO);
      const ped = rotas.reduce((a, r) => a + r.pedidos, 0);
      const efRota = (r?: LinhaGrupo) => (r ? `${fmtPct(r.eficiencia)} · ${fmtNum(r.realizadas)} de ${fmtNum(r.pedidos)} pedidos` : '');
      return (
        <div className={s.kpisDuasLinhas}>
          <Kpis>
            <Kpi rotulo="Rotas" ajuda={AJUDA.operacoes} valor={fmtNum(fe.length)} contexto={`${rotas.length} títulos de rotas distintos`} />
            <Kpi rotulo="Pedidos totais" valor={fmtNum(t.pedidos)} />
            <Kpi rotulo="Pedidos retornados" valor={fmtNum(t.retornos)} contexto={`em ${opsComRetorno} operação(ões)`} />
            <Kpi rotulo="Pontualidade & Entrega média do período" eficiencia valor={fmtPct(t.eficiencia)} semaforo={t.semaforo} contexto="Média ponderada pelos pedidos" />
            <Kpi rotulo="Rotas abaixo de 95%" valor={abaixo.length} semaforo={abaixo.length ? 'VERMELHO' : 'VERDE'} contexto={`de ${rotas.length} rotas`} />
            <Kpi rotulo="Média pedidos por rota" valor={rotas.length ? (ped / rotas.length).toFixed(1).replace('.', ',') : '—'} />
          </Kpis>
          <Kpis>
            {variosDias && (
              <Kpi
                rotulo="Rota de maior volume acumulado"
                valor={topRota?.chave ?? '—'}
                menor
                contexto={topRota ? `${fmtNum(topRota.pedidos)} pedidos em ${topRota.operacoes} operação(ões)` : ''}
              />
            )}
            <Kpi
              rotulo="Maior volume em operação única"
              valor={topOp?.rota ?? '—'}
              menor
              contexto={topOp ? `${fmtNum(topOp.pedidos)} pedidos · ID ${topOp.idCarga} · ${fmtData(topOp.data)}` : ''}
            />
            <Kpi rotulo="Rota com pior pontualidade & entrega acumulada" valor={pior?.chave ?? '—'} menor semaforo={pior?.semaforo ?? null} contexto={efRota(pior)} />
            <Kpi rotulo="Rota com melhor pontualidade & entrega acumulada" valor={melhor?.chave ?? '—'} menor semaforo={melhor?.semaforo ?? null} contexto={efRota(melhor)} ajuda="Empate na pontualidade & entrega: vale a rota com mais pedidos." />
          </Kpis>
        </div>
      );
    },
  },
  { id: 'rotas.comSemVale', aba: 'rotas', rotulo: 'Pontualidade & Entrega: sem vale × com vale', render: (c) => <ComSemVale c={c} /> },
  {
    // Pedido de 25/11/2026: pontualidade & entrega das rotas no tempo (todas ou uma rota). Não aparece na visão diária.
    id: 'rotas.eficienciaTempo', aba: 'rotas', rotulo: 'Pontualidade & Entrega das rotas no tempo (semanal / mensal)',
    visivel: (c) => eixoTempo(c, false) !== null,
    render: (c) => <EficienciaRotasTempo c={c} />,
  },
  {
    // Pedido de 25/11/2026: rotas com vale × sem vale, sobrepostas (pontualidade & entrega só dos pedidos). Não aparece na visão diária.
    id: 'rotas.comSemValeTempo', aba: 'rotas', rotulo: 'Rotas com vale × sem vale no tempo (semanal / mensal)',
    visivel: (c) => eixoTempo(c, false) !== null,
    render: (c) => {
      const eixo = eixoTempo(c, false)!;
      const ef = (ops: Entrega[]) => {
        const g = new Map(porGrupo(ops, eixo.chave).map((x) => [x.chave, x.eficiencia]));
        return eixo.chaves.map((k) => g.get(k) ?? null);
      };
      const com = c.fe.filter((e) => (e.vales ?? 0) > 0);
      const sem = c.fe.filter((e) => !(e.vales ?? 0));
      return (
        <Painel
          titulo="Rotas com vale × sem vale no tempo"
          sub="Pontualidade & Entrega só dos pedidos, dia a dia: rotas que levaram vale (teal) × rotas que não levaram (cinza)"
          ajuda={AJUDA.comSemVale}
        >
          <GraficoSobreposto semLetras rotulos={eixo.rotulos} a={ef(sem)} b={ef(com)} nomeA={`Sem vale (${fmtNum(sem.length)} op.)`} nomeB={`Com vale (${fmtNum(com.length)} op.)`} formato="pct" />
        </Painel>
      );
    },
  },
  {
    id: 'rotas.volume', aba: 'rotas', rotulo: 'Rotas por quantidade de pedidos',
    render: (c) => {
      const rotas = d(c.fe).rotas;
      return (
        <Ranking
          titulo="Rotas por quantidade de pedidos"
          sub={`Pedidos · ${rotas.length} rota(s)`}
          dados={rotas.map((r) => [r.chave, r.pedidos])}
          ordemPadrao="desc"
          inicial={15}
          impressao={c.impressao}
        />
      );
    },
  },
  {
    id: 'rotas.eficiencia', aba: 'rotas', rotulo: 'Pontualidade & Entrega por rota (com NFs, entregues e ocorrências)',
    render: (c) => <RankingRotas c={c} />,
  },
  {
    id: 'rotas.tabela', aba: 'rotas', rotulo: 'Tabela de rotas',
    render: (c) => {
      const colunas = colGrupo('Rota');
      // Pontualidade & Entrega oficial = só pedidos; ao lado, vales e ponderada de ambos (decisão de 23/11/2026, noite).
      const iEf = colunas.findIndex((x) => x.rotulo === 'Pontualidade & Entrega');
      colunas.splice(
        iEf,
        1,
        { rotulo: 'P&E pedidos', valor: (l) => l.eficiencia, render: (l) => <EfCor v={l.eficiencia} />, num: true },
        { rotulo: 'Vales', valor: (l) => l.vales ?? 0, render: (l) => (l.vales ? `${fmtNum(l.valesRealizados ?? 0)}/${fmtNum(l.vales)}` : '—'), num: true },
        { rotulo: 'P&E vales', valor: (l) => l.eficienciaVales ?? -1, render: (l) => (l.vales ? <EfCor v={l.eficienciaVales} /> : '—'), num: true },
        { rotulo: 'Ponderada', valor: (l) => l.eficienciaPonderada ?? -1, render: (l) => <EfCor v={l.eficienciaPonderada} destaque />, num: true },
      );
      const iSem = colunas.findIndex((x) => x.rotulo === 'Semáforo');
      if (iSem >= 0) colunas.splice(iSem, 1);
      // Na tela, o nome da rota abre o pop-up com todas as operações dela.
      if (c.abrirDetalhe) {
        const abrir = c.abrirDetalhe;
        colunas[0] = {
          ...colunas[0],
          render: (l) => (
            <button type="button" className={s.linkDia} onClick={() => abrir({ tipo: 'rota', nome: l.chave })} title="Ver todas as operações desta rota">
              {l.chave}
            </button>
          ),
        };
      }
      return (
        <Painel titulo="Todas as rotas" sub={`${d(c.fe).rotas.length} rota(s)${c.abrirDetalhe ? ' · clique no nome para ver as operações' : ''}`}>
          <T c={c} linhas={d(c.fe).rotas} colunas={colunas} ordemInicial={{ coluna: 3, desc: true }} />
        </Painel>
      );
    },
  },
  {
    id: 'rotas.retornos', aba: 'rotas', rotulo: 'Pedidos retornados por rota',
    render: (c) => {
      // Cancelamentos + reentregas de cada operação (BASE_DIARIA), somados pela rota.
      const rotas = d(c.fe).rotas;
      const comRetorno = rotas.filter((r) => r.retornos > 0).length;
      const reent = rotas.reduce((a, r) => a + r.reentrega, 0);
      const canc = rotas.reduce((a, r) => a + r.cancelamento, 0);
      return (
        <RankingEmpilhado
          titulo="Pedidos retornados por rota"
          sub={`${reent + canc} pedido(s) retornado(s) em ${comRetorno} rota(s) · colunas da planilha diária${c.impressao ? '' : ' · clique na rota para ver as notas · "Ver todos" inclui rotas sem retorno'}`}
          cabecalho={['Rota', 'Pedidos retornados']}
          series={[
            { nome: `Reentregas (${reent})`, cor: 'var(--amarelo)' },
            { nome: `Cancelamentos (${canc})`, cor: 'var(--vermelho)' },
          ]}
          dados={rotas.map((r) => ({ rotulo: r.chave, partes: [r.reentrega, r.cancelamento] }))}
          inicial={Math.max(1, Math.min(15, comRetorno))}
          impressao={c.impressao}
          textoZerados={(n) => `Demais ${n} rotas sem pedido retornado no período.`}
          filtroSeries={['Reentregas', 'Cancelamentos']}
          expandir={(x, serie) => <NotasDaRota c={c} rota={x.rotulo} serie={serie} />}
        />
      );
    },
  },
  {
    id: 'rotas.recorrencia', aba: 'rotas', rotulo: 'Recorrência das rotas',
    visivel: (c) => new Set(c.fe.map((e) => e.data)).size > 1,
    render: (c) => {
      // Quantos dias cada rota operou no período, separando dias na meta e abaixo da meta.
      const porRotaDia = porGrupo(c.fe, (e) => `${e.rota}\u0000${e.data}`);
      const m = new Map<string, [number, number]>();
      for (const g of porRotaDia) {
        const rota = g.chave.split('\u0000')[0];
        const v = m.get(rota) ?? [0, 0];
        if (g.eficiencia !== null && g.eficiencia < META_EFICIENCIA) v[1]++;
        else v[0]++;
        m.set(rota, v);
      }
      const dias = new Set(c.fe.map((e) => e.data)).size;
      return (
        <RankingEmpilhado
          titulo="Recorrência das rotas"
          sub={`Dias em que cada rota operou, de ${dias} dia(s) com operação no período${c.impressao ? '' : ' · clique na rota para ver a pontualidade & entrega dia a dia'}`}
          cabecalho={['Rota', 'Dias operados']}
          series={[
            { nome: 'Dias na meta (≥ 98%)', cor: 'var(--verde)' },
            { nome: 'Dias abaixo da meta', cor: 'var(--vermelho)' },
          ]}
          dados={[...m].map(([rota, partes]) => ({ rotulo: rota, partes }))}
          inicial={15}
          impressao={c.impressao}
          expandir={(x) => <EficienciaDiasRota c={c} rota={x.rotulo} />}
        />
      );
    },
  },
  {
    id: 'rotas.veiculos', aba: 'rotas', rotulo: 'Controle de veículos (por placa)',
    render: (c) => {
      // Uma linha por placa: quantas rotas (operações) fez e com que pontualidade & entrega.
      const porPlaca = porGrupo(c.fe, (e) => e.veiculo);
      const extras = new Map<string, { rotas: Set<string>; motoristas: Set<string> }>();
      for (const e of c.fe) {
        const x = extras.get(e.veiculo) ?? { rotas: new Set<string>(), motoristas: new Set<string>() };
        x.rotas.add(e.rota);
        if (e.motorista) x.motoristas.add(rotuloPessoa(e.motorista, e.transportadoras.motorista));
        extras.set(e.veiculo, x);
      }
      const abaixo = porPlaca.filter((p) => p.eficiencia !== null && p.eficiencia < META_EFICIENCIA).length;
      return (
        <Painel
          titulo="Controle de veículos (por placa)"
          sub={`${porPlaca.length} veículo(s) · ${c.fe.length} rota(s) feita(s) no período · ${abaixo} veículo(s) abaixo da meta de 98%`}
        >
          <T
            c={c}
            linhas={porPlaca}
            ordemInicial={{ coluna: 1, desc: true }}
            colunas={[
              { rotulo: 'Placa', valor: (p) => p.chave, mono: true },
              { rotulo: 'Rotas feitas', valor: (p) => p.operacoes, num: true },
              { rotulo: 'Pontualidade & Entrega', valor: (p) => p.eficiencia, render: (p) => <EfCor v={p.eficiencia} />, num: true },
              { rotulo: 'Pedidos', valor: (p) => p.pedidos, num: true },
              { rotulo: 'Realizadas', valor: (p) => p.realizadas, num: true },
              { rotulo: 'Retornos', valor: (p) => p.retornos, num: true },
              { rotulo: 'Rotas atendidas', valor: (p) => [...(extras.get(p.chave)?.rotas ?? [])].sort().join(', ') },
              { rotulo: 'Motorista(s)', valor: (p) => [...(extras.get(p.chave)?.motoristas ?? [])].sort().join(', ') },
            ]}
          />
        </Painel>
      );
    },
  },

  // ============================== EQUIPE (revisão de 24/11/2026)
  // ============================== EFICIÊNCIA (pedido de 01/12/2026)
  {
    id: 'efi.kpis', aba: 'eficiencia', rotulo: 'Indicadores de eficiência',
    render: (c) => {
      const r = calcularEficiencia(c);
      const t = r.total;
      const valor = r.ligadas.reduce((a, o) => a + (o.valorTotal ?? 0), 0);
      const dif = t.eficiencia !== null && t.pontualidade !== null ? t.eficiencia - t.pontualidade : null;
      const motivos = new Map<string, Set<string>>();
      for (const o of r.ligadas) motivos.set(o.motivo || '(sem motivo)', (motivos.get(o.motivo || '(sem motivo)') ?? new Set()).add(o.nf));
      const topMotivo = [...motivos].sort((a, b) => b[1].size - a[1].size)[0];
      const logistica = nfsDistintas(r.ligadas.filter((o) => chave(o.setor) === 'LOGISTICA'));
      const comercial = nfsDistintas(r.ligadas.filter((o) => chave(o.setor) === 'COMERCIAL'));
      // Vales do período: a mesma conta da aba Vales (planilha de vales, nas operações filtradas).
      const vales = calcularVales(c);
      const ocVale = nfsDistintas(r.ligadas.filter((o) => chave(o.conclusao) === 'VALE'));
      return (
        <div className={s.kpisDuasLinhas}>
          <Kpis>
            <Kpi rotulo="Eficiência" ajuda={AJUDA.eficienciaReal} valor={fmtPct(t.eficiencia)} contexto={`${fmtNum(t.perfeitas)} de ${fmtNum(t.pedidos)} pedidos sem problema`} />
            <Kpi rotulo="Pedidos" valor={fmtNum(t.pedidos)} contexto={`${fmtNum(t.nfs)} NFs nos romaneios do Fusion (${fmtNum(t.operacoes - r.opsSemRomaneio)} de ${fmtNum(t.operacoes)} operações)`} />
            <Kpi rotulo="NFs com ocorrência (SAC)" ajuda={AJUDA.ocorrenciasSac} valor={fmtNum(t.comOcorrencia)} cor={t.comOcorrencia ? 'var(--vermelho)' : undefined} contexto={`${fmtNum(r.ligadas.length)} produto(s) · ${fmtMoeda(valor)}`} />
            <Kpi rotulo="Não entregues" valor={fmtNum(t.naoEntregues)} contexto="pedidos − realizadas (planilha diária)" />
            <Kpi rotulo="Pontualidade & Entrega" ajuda={AJUDA.pontualidadeEntrega} eficiencia semaforo={semaforo(t.pontualidade)} valor={fmtPct(t.pontualidade)} contexto={dif === null ? 'para comparar' : `eficiência ${pp(Math.abs(dif))} ${dif <= 0 ? 'abaixo' : 'acima'}`} />
          </Kpis>
          <Kpis>
            <Kpi rotulo="Motivo mais frequente" valor={topMotivo?.[0] ?? '—'} menor contexto={topMotivo ? `${fmtNum(topMotivo[1].size)} NF(s)` : ''} />
            <Kpi rotulo="Setor responsável" valor={`${fmtNum(logistica)} × ${fmtNum(comercial)}`} menor contexto="NFs: logística × comercial" />
            <Kpi rotulo="Rotas com ocorrência" valor={fmtNum(r.rotas.filter((x) => x.comOcorrencia > 0).length)} menor contexto={`de ${fmtNum(r.rotas.length)} rota(s)`} />
            <Kpi
              rotulo="Vales no período"
              ajuda={`${AJUDA.vale} Mesma contagem da aba Vales (cada ida conta). Embaixo: NFs com ocorrência no SAC concluídas como VALE.`}
              valor={fmtNum(vales.total)}
              menor
              contexto={`${fmtNum(vales.distintos)} código(s) distinto(s) · ${fmtNum(ocVale)} NF(s) do SAC viraram vale`}
            />
            <Kpi
              rotulo="Ocorrências sem romaneio"
              valor={fmtNum(nfsDistintas(r.semRomaneio))}
              menor
              ajuda="NFs da planilha do SAC no período que não foram achadas em nenhum romaneio do Fusion (até 10 dias da data da ocorrência). Não entram na %; aparecem na tabela de registros."
              contexto="NF(s) fora da %"
            />
          </Kpis>
        </div>
      );
    },
  },
  {
    id: 'efi.tempo', aba: 'eficiencia', rotulo: 'Eficiência × Pontualidade & Entrega no tempo (semanal / mensal)',
    visivel: (c) => eixoTempo(c, false) !== null,
    render: (c) => {
      const eixo = eixoTempo(c, false)!;
      const r = calcularEficiencia(c);
      const g = new Map(r.agrupar(r.ops, (x) => eixo.chave(x.e)).map((x) => [x.chave, x]));
      return (
        <Painel titulo="Eficiência × Pontualidade & Entrega no tempo" sub="Eficiência (teal) = pedidos sem problema; Pontualidade & Entrega (cinza) = pedidos realizados" ajuda={AJUDA.eficienciaReal}>
          <GraficoSobreposto
            semLetras
            rotulos={eixo.rotulos}
            a={eixo.chaves.map((k) => g.get(k)?.pontualidade ?? null)}
            b={eixo.chaves.map((k) => g.get(k)?.eficiencia ?? null)}
            nomeA="Pontualidade & Entrega"
            nomeB="Eficiência"
            formato="pct"
          />
        </Painel>
      );
    },
  },
  {
    id: 'efi.rotas', aba: 'eficiencia', rotulo: 'Eficiência por rota',
    render: (c) => {
      const r = calcularEficiencia(c);
      // Rota com poucos pedidos no período vira 0% ou 100% por acaso: fica só na tabela.
      const minimo = c.visao === 'dia' ? 0 : c.visao === 'semana' ? 10 : 20;
      const rotas = r.rotas.filter((x) => x.pedidos >= minimo);
      const porRota = new Map(rotas.map((x) => [x.chave, x]));
      return (
        <Ranking
          titulo="Eficiência por rota"
          sub={`Pedidos sem problema ÷ pedidos · ${rotas.length} rota(s)${minimo ? ` com ${minimo} pedidos ou mais (as demais estão na tabela)` : ''}${c.impressao ? '' : ' · clique na rota para ver as ocorrências dela'}`}
          ajuda={AJUDA.eficienciaReal}
          dados={rotas.map((x) => [x.chave, (x.eficiencia ?? 0) * 100])}
          formatar={pctBarra}
          min={0}
          max={100}
          ordemPadrao="asc"
          inicial={15}
          impressao={c.impressao}
          extra={(rota) => {
            const x = porRota.get(rota);
            return x ? `${fmtNum(x.comOcorrencia)} ocorr. · ${fmtNum(x.naoEntregues)} não entr. de ${fmtNum(x.pedidos)} pedidos` : '';
          }}
          expandir={(rota) => <OcorrenciasDe c={c} rota={rota} />}
        />
      );
    },
  },
  {
    id: 'efi.motivos', aba: 'eficiencia', rotulo: 'Ocorrências por motivo',
    render: (c) => {
      const r = calcularEficiencia(c);
      const m = new Map<string, Set<string>>();
      for (const o of r.ligadas) m.set(o.motivo || '(sem motivo)', (m.get(o.motivo || '(sem motivo)') ?? new Set()).add(o.nf));
      return (
        <Ranking
          titulo="Ocorrências por motivo"
          sub={`NFs com ocorrência no SAC · ${m.size} motivo(s)${c.impressao ? '' : ' · clique no motivo para ver as NFs e as rotas'}`}
          dados={[...m].map(([k, v]) => [k, v.size])}
          formatar={fmtNum}
          ordemPadrao="desc"
          inicial={12}
          rotuloLargo
          impressao={c.impressao}
          expandir={(motivo) => <OcorrenciasDe c={c} motivo={motivo} />}
        />
      );
    },
  },
  {
    // Pedido de 01/12/2026: clientes com mais ocorrências no período, para saber onde ter mais cuidado.
    id: 'efi.clientes', aba: 'eficiencia', rotulo: 'Ocorrências por cliente',
    render: (c) => {
      const r = calcularEficiencia(c);
      const m = new Map<string, { nfs: Set<string>; valor: number; motivos: Map<string, number>; rotas: Set<string> }>();
      for (const o of r.ligadas) {
        const k = clienteDe(o);
        if (!m.has(k)) m.set(k, { nfs: new Set(), valor: 0, motivos: new Map(), rotas: new Set() });
        const x = m.get(k)!;
        if (!x.nfs.has(o.nf)) x.motivos.set(o.motivo || '(sem motivo)', (x.motivos.get(o.motivo || '(sem motivo)') ?? 0) + 1);
        x.nfs.add(o.nf);
        x.valor += o.valorTotal ?? 0;
        const rota = r.rotaDaOcorrencia(o);
        if (rota) x.rotas.add(rota);
      }
      const repetem = [...m.values()].filter((x) => x.nfs.size > 1).length;
      return (
        <Ranking
          titulo="Ocorrências por cliente"
          sub={`NFs com ocorrência no SAC · ${fmtNum(m.size)} cliente(s), ${fmtNum(repetem)} com mais de uma NF${c.impressao ? '' : ' · clique no cliente para ver as NFs'}`}
          dados={[...m].map(([k, x]) => [k, x.nfs.size])}
          formatar={fmtNum}
          ordemPadrao="desc"
          inicial={15}
          rotuloLargo
          impressao={c.impressao}
          extra={(k) => {
            const x = m.get(k);
            if (!x) return '';
            const top = [...x.motivos].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
            return `${fmtMoeda(x.valor)} · ${x.rotas.size} rota(s) · ${top.toLowerCase()}`;
          }}
          expandir={(k) => <OcorrenciasDe c={c} cliente={k} />}
        />
      );
    },
  },
  {
    id: 'efi.setor', aba: 'eficiencia', rotulo: 'Ocorrências por setor e conclusão',
    render: (c) => {
      const r = calcularEficiencia(c);
      const m = new Map<string, Set<string>>();
      for (const o of r.ligadas) {
        const k = `${o.setor || 'SEM SETOR'} · ${o.conclusao || 'SEM CONCLUSÃO'}`;
        m.set(k, (m.get(k) ?? new Set()).add(o.nf));
      }
      return (
        <Ranking
          titulo="Ocorrências por setor e conclusão"
          sub="NFs · setor responsável · conclusão (vale ou devolução parcial)"
          dados={[...m].map(([k, v]) => [k, v.size])}
          formatar={fmtNum}
          ordemPadrao="desc"
          rotuloLargo
          impressao={c.impressao}
        />
      );
    },
  },
  {
    id: 'efi.tabela', aba: 'eficiencia', rotulo: 'Tabela de eficiência por rota',
    render: (c) => {
      const r = calcularEficiencia(c);
      const colunas: Coluna<GrupoEficiencia>[] = [
        { rotulo: 'Rota', valor: (l) => l.chave },
        { rotulo: 'Operações', valor: (l) => l.operacoes, num: true },
        { rotulo: 'Pedidos', valor: (l) => l.pedidos, num: true },
        { rotulo: 'NFs Fusion', valor: (l) => l.nfs, num: true },
        { rotulo: 'Não entregues', valor: (l) => l.naoEntregues, num: true },
        { rotulo: 'Com ocorrência', valor: (l) => l.comOcorrencia, num: true },
        { rotulo: 'Sem problema', valor: (l) => l.perfeitas, num: true },
        { rotulo: 'Eficiência', valor: (l) => l.eficiencia ?? -1, render: (l) => <strong>{fmtPct(l.eficiencia)}</strong>, num: true },
        { rotulo: 'P&E', valor: (l) => l.pontualidade ?? -1, render: (l) => <EfCor v={l.pontualidade} />, num: true },
        { rotulo: 'Diferença', valor: (l) => (l.eficiencia ?? 0) - (l.pontualidade ?? 0), render: (l) => (l.eficiencia === null || l.pontualidade === null ? '—' : pp(l.eficiencia - l.pontualidade)), num: true },
      ];
      return (
        <Painel titulo="Eficiência por rota" sub={`${r.rotas.length} rota(s) · P&E = Pontualidade & Entrega · NFs Fusion = NFs nos romaneios, só para conferência`} ajuda={AJUDA.eficienciaReal}>
          <T c={c} linhas={r.rotas} colunas={colunas} ordemInicial={{ coluna: 5, desc: true }} />
        </Painel>
      );
    },
  },
  {
    id: 'efi.registros', aba: 'eficiencia', rotulo: 'Registros de ocorrências',
    render: (c) => {
      const r = calcularEficiencia(c);
      const linhas = [...r.ligadas, ...r.semRomaneio];
      const colunas: Coluna<(typeof linhas)[number]>[] = [
        { rotulo: 'Data', valor: (o) => o.data, render: (o) => fmtData(o.data) },
        { rotulo: 'Romaneio', valor: (o) => o.dataRomaneio ?? '', render: (o) => (o.idCarga ? `${fmtData(o.dataRomaneio!)} · ${o.idCarga}` : 'não achado') },
        { rotulo: 'Rota', valor: (o) => r.rotaDaOcorrencia(o) },
        { rotulo: 'NF', valor: (o) => o.nf },
        { rotulo: 'Cliente', valor: (o) => o.cliente },
        { rotulo: 'Motivo', valor: (o) => o.motivo },
        { rotulo: 'Produto', valor: (o) => o.produto },
        { rotulo: 'Qtd.', valor: (o) => o.quantidade ?? 0, render: (o) => (o.quantidade === null ? '—' : fmtNum(o.quantidade)), num: true },
        { rotulo: 'Valor', valor: (o) => o.valorTotal ?? 0, render: (o) => (o.valorTotal === null ? '—' : fmtMoeda(o.valorTotal)), num: true },
        { rotulo: 'Setor', valor: (o) => o.setor },
        { rotulo: 'Conclusão', valor: (o) => o.conclusao },
        { rotulo: 'SAC', valor: (o) => o.statusSac },
      ];
      return (
        <Painel titulo="Registros de ocorrências" sub={`${fmtNum(linhas.length)} linha(s) de produto · ${fmtNum(nfsDistintas(linhas))} NF(s) · fonte: aba OCORRENCIAS da planilha do SAC`}>
          <T c={c} linhas={linhas} colunas={colunas} ordemInicial={{ coluna: 0, desc: true }} buscavel placeholderBusca="Buscar NF, cliente, motivo, produto..." porPagina={25} />
        </Painel>
      );
    },
  },

  {
    id: 'equipe.kpis', aba: 'equipe', rotulo: 'Indicadores da equipe',
    render: ({ fe }) => {
      const { motoristas, ajudantes } = d(fe);
      const faixa = (l: LinhaGrupo[], x: Semaforo) => l.filter((a) => a.semaforo === x).length;
      const quem = (x: Semaforo) => `${faixa(motoristas, x)} motorista(s) · ${faixa(ajudantes, x)} ajudante(s)`;
      const opsComAj = fe.filter((e) => e.ajudante || e.ajudante2).length;
      // Por motorista/dia: cada motorista em cada dia conta uma vez.
      const diasMotorista = new Set(fe.filter((e) => e.motorista).map((e) => `${e.data}|${rotuloPessoa(e.motorista, e.transportadoras.motorista)}`)).size;
      const pedidos = fe.reduce((a, e) => a + e.pedidos, 0);
      const devolucoes = fe.reduce((a, e) => a + e.cancelamento + e.reentrega, 0);
      const porDia = (n: number) => (diasMotorista ? (n / diasMotorista).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—');
      const nBaixa = faixa(motoristas, 'VERMELHO') + faixa(ajudantes, 'VERMELHO');
      return (
        <Kpis>
          <Kpi rotulo="Motoristas ativos" valor={motoristas.length} contexto={`${fe.length} operações`} />
          <Kpi rotulo="Ajudantes ativos" valor={ajudantes.length} contexto={`${opsComAj}/${fe.length} operações com ajudante`} />
          <Kpi rotulo="Pessoas em baixa pontualidade & entrega" valor={nBaixa} semaforo={nBaixa ? 'VERMELHO' : 'VERDE'} contexto={`Abaixo de 95%: ${quem('VERMELHO')}`} />
          <Kpi rotulo="Pessoas em média pontualidade & entrega" valor={faixa(motoristas, 'AMARELO') + faixa(ajudantes, 'AMARELO')} semaforo="AMARELO" contexto={`95% a 97,99%: ${quem('AMARELO')}`} />
          <Kpi rotulo="Pessoas em alta pontualidade & entrega" valor={faixa(motoristas, 'VERDE') + faixa(ajudantes, 'VERDE')} semaforo="VERDE" contexto={`98% ou mais: ${quem('VERDE')}`} />
          <Kpi
            rotulo="Pedidos por motorista/dia"
            ajuda="Pedidos ÷ dias trabalhados pelos motoristas (cada motorista em cada dia conta uma vez)."
            valor={porDia(pedidos)}
            contexto={`${fmtNum(pedidos)} pedidos em ${fmtNum(diasMotorista)} dia(s)-motorista`}
          />
          <Kpi
            rotulo="Devoluções por motorista/dia"
            ajuda="Pedidos que voltaram (cancelados ou para reentrega) ÷ dias trabalhados pelos motoristas."
            valor={porDia(devolucoes)}
            contexto={`${fmtNum(devolucoes)} devoluções em ${fmtNum(diasMotorista)} dia(s)-motorista`}
          />
        </Kpis>
      );
    },
  },
  // ---- Coluna da esquerda: motoristas. Coluna da direita: ajudantes. (LAYOUT.equipe)
  { id: 'equipe.motVolume', aba: 'equipe', rotulo: 'Número de pedidos - Motorista', render: (c) => <PedidosPessoa c={c} tipo="motorista" /> },
  { id: 'equipe.ajuVolume', aba: 'equipe', rotulo: 'Número de pedidos - Ajudante', render: (c) => <PedidosPessoa c={c} tipo="ajudante" /> },
  {
    id: 'equipe.motOperacoes', aba: 'equipe', rotulo: 'Número de operações - Motorista',
    visivel: (c) => new Set(c.fe.map((e) => e.data)).size > 1,
    render: (c) => <OperacoesPessoa c={c} tipo="motorista" />,
  },
  {
    id: 'equipe.ajuOperacoes', aba: 'equipe', rotulo: 'Número de operações - Ajudante',
    visivel: (c) => new Set(c.fe.map((e) => e.data)).size > 1,
    render: (c) => <OperacoesPessoa c={c} tipo="ajudante" />,
  },
  { id: 'equipe.motEficiencia', aba: 'equipe', rotulo: 'Pontualidade & Entrega - Motorista', render: (c) => <EficienciaPessoa c={c} tipo="motorista" /> },
  { id: 'equipe.ajuEficiencia', aba: 'equipe', rotulo: 'Pontualidade & Entrega - Ajudante', render: (c) => <EficienciaPessoa c={c} tipo="ajudante" /> },
  {
    id: 'equipe.motTabela', aba: 'equipe', rotulo: 'Lista de motoristas',
    render: (c) => <TabelaPessoas c={c} tipo="motorista" linhas={d(c.fe).motoristas} />,
  },
  {
    id: 'equipe.ajuTabela', aba: 'equipe', rotulo: 'Lista de ajudantes',
    render: (c) => <TabelaPessoas c={c} tipo="ajudante" linhas={d(c.fe).ajudantes} />,
  },

  // ============================== DEVOLUÇÕES
  {
    id: 'dev.kpis', aba: 'devolucoes', rotulo: 'Indicadores de devoluções',
    render: ({ fe, fd }) => {
      // Revisão de 24/11/2026. Linha de cima: devoluções, reentregas, cancelamentos, rotas com devolução.
      // Linha de baixo: cliente com mais devoluções | valor das reentregas | valor dos cancelamentos | rota com mais devoluções.
      const r = resumoDevolucoes(fd);
      const pctDev = (n: number) => (r.total ? `${fmtPct(n / r.total, 0)} das devoluções` : '');
      // Valor arriscado em reentregas: valor das NFs (distintas) que tiveram reentrega no período.
      const nfReent = new Map<string, number>();
      for (const x of fd) if (x.tratativa === 'REENTREGA') nfReent.set(x.nf, Math.max(nfReent.get(x.nf) ?? 0, x.valor));
      const valorReent = [...nfReent.values()].reduce((a, v) => a + v, 0);
      const valorCanc = fd.filter((x) => x.tratativa === 'CANCELAR').reduce((a, x) => a + x.valor, 0);
      // Rotas (operações) com ao menos uma devolução: mesmo dia + mesma placa.
      const comDev = new Set(fd.map((x) => `${x.data}|${placaChave(x.veiculo)}`));
      const opsEnvolvidas = fe.filter((e) => comDev.has(`${e.data}|${placaChave(e.veiculo)}`)).length;
      // Maior recorrência no período: cliente e rota que mais aparecem na base de devoluções.
      const [topCliente] = contar(fd.filter((x) => x.cliente), (x) => x.cliente);
      const [topRota] = contar(fd.filter((x) => x.rota), (x) => x.rota);
      return (
        <div className={s.kpisGradeDev}>
          <Kpi
            rotulo="Devoluções"
            ajuda={AJUDA.ocorrenciasDev}
            valor={fmtNum(r.total)}
            contexto={`${fmtNum(r.nfs)} NF(s) + ${fmtNum(r.novasTentativas)} nova(s) tentativa(s) · ${r.clientes} cliente(s)`}
          />
          <Kpi rotulo="Reentregas" ajuda={AJUDA.reentregas} valor={fmtNum(r.reentregas)} cor="var(--amarelo)" contexto={pctDev(r.reentregas)} />
          <Kpi rotulo="Cancelamentos" ajuda={AJUDA.cancelamentos} valor={fmtNum(r.cancelamentos)} cor="var(--vermelho)" contexto={pctDev(r.cancelamentos)} />
          <Kpi rotulo="Rotas com devolução" ajuda={AJUDA.opsEnvolvidas} valor={fmtNum(opsEnvolvidas)} de={fmtNum(fe.length)} contexto="Operações com ao menos uma NF devolvida" />
          <Kpi
            rotulo="Cliente com mais devoluções"
            ajuda="Cliente que mais aparece na base de devoluções no período (cada tentativa conta)."
            valor={topCliente?.[0] ?? '—'}
            menor
            contexto={topCliente ? `${fmtNum(topCliente[1])} devolução(ões) no período` : 'sem devoluções'}
          />
          <Kpi
            rotulo="Valor arriscado em reentregas"
            ajuda="Soma do valor das NFs que tiveram reentrega no período (cada NF conta uma vez, mesmo com várias tentativas)."
            valor={fmtMoeda(valorReent)}
            cor="var(--amarelo)"
            menor
            contexto={`${fmtNum(nfReent.size)} NF(s) em reentrega`}
          />
          <Kpi rotulo="Valor de cancelamentos" valor={fmtMoeda(valorCanc)} cor="var(--vermelho)" menor contexto="Soma das NFs canceladas no período" />
          <Kpi
            rotulo="Rota com mais devoluções"
            ajuda="Rota que mais aparece na base de devoluções no período (cada tentativa conta)."
            valor={topRota?.[0] ?? '—'}
            menor
            contexto={topRota ? `${fmtNum(topRota[1])} devolução(ões) no período` : 'sem devoluções'}
          />
        </div>
      );
    },
  },
  {
    id: 'dev.mapeamento', aba: 'devolucoes', rotulo: 'Mapeamento das reentregas',
    render: ({ fd, devolucoesTodas, saidasNF, ultimaDataDevolucoes }) => {
      // Desfecho de cada NF que foi para reentrega no período (ciclo da NF em todo o histórico).
      const ciclos = ciclosNF(devolucoesTodas, hojeIso(), { saidas: saidasNF, ultimaDataDevolucoes });
      const nfs = [...new Set(fd.filter((x) => x.tratativa === 'REENTREGA').map((x) => x.nf))];
      const abertas = new Set(nfs.filter((nf) => ciclos.get(nf)?.situacao === 'em_andamento'));
      const canceladas = nfs.filter((nf) => ciclos.get(nf)?.situacao === 'cancelada').length;
      const entregues = nfs.filter((nf) => ciclos.get(nf)?.situacao === 'entregue').length;
      const valorAbertas = fd.filter((x) => x.tratativa === 'REENTREGA' && abertas.has(x.nf)).reduce((a, x) => a + x.valor, 0);
      const pct = (n: number) => (nfs.length ? fmtPct(n / nfs.length, 0) : '—');
      return (
        <Painel titulo="Mapeamento das reentregas" sub="Desfecho das NFs que foram para reentrega no período (acompanhadas pelo número da NF nos romaneios)" ajuda={AJUDA.reentregasNfs}>
          <div className={s.mapeamento}>
            <div className={s.mapeamentoDestaque}>
              <span className="rotulo">Reentregas mapeadas</span>
              <strong>{fmtNum(nfs.length)}</strong>
              <span className={s.kpiCtx}>NFs distintas com reentrega no período</span>
              <div className={s.mapeamentoBarra}>
                {nfs.length > 0 && (
                  <>
                    <span style={{ width: `${(entregues / nfs.length) * 100}%`, background: 'var(--verde)' }} title={`Concluídas: ${entregues}`} />
                    <span style={{ width: `${(abertas.size / nfs.length) * 100}%`, background: 'var(--amarelo)' }} title={`Em aberto: ${abertas.size}`} />
                    <span style={{ width: `${(canceladas / nfs.length) * 100}%`, background: 'var(--vermelho)' }} title={`Canceladas: ${canceladas}`} />
                  </>
                )}
              </div>
            </div>
            <Kpis>
              <Kpi rotulo="Reentregas em aberto" ajuda={AJUDA.reentregasAbertas} valor={fmtNum(abertas.size)} cor="var(--amarelo)" contexto={`${pct(abertas.size)} · sem desfecho confirmado`} />
              <Kpi rotulo="Reentregas concluídas" valor={fmtNum(entregues)} cor="var(--verde)" contexto={`${pct(entregues)} · a NF saiu de novo e não voltou`} />
              <Kpi rotulo="Reentregas canceladas" valor={fmtNum(canceladas)} cor="var(--vermelho)" contexto={`${pct(canceladas)} · inclui refaturadas e malha fina`} />
              <Kpi rotulo="Valor de reentregas em aberto" valor={fmtMoeda(valorAbertas)} menor contexto="NFs ainda sem desfecho" />
            </Kpis>
          </div>
        </Painel>
      );
    },
  },
  {
    id: 'dev.tempo', aba: 'devolucoes', rotulo: 'Devoluções no tempo (visão mensal)',
    visivel: (c) => c.visao === 'mes',
    render: (c) => <DevolucoesNoTempo c={c} />,
  },
  {
    id: 'dev.motivos', aba: 'devolucoes', rotulo: 'Ocorrências por motivo',
    render: (c) => {
      // Cada barra = ocorrências do motivo, dividida em reentregas e cancelamentos.
      const codigo = new Map(c.motivos.map((m) => [chave(m.descricao), m.codigo]));
      const porMotivo = new Map<string, { rotulo: string; partes: [number, number] }>();
      for (const x of c.fd) {
        const k = chave(x.motivo);
        const v = porMotivo.get(k) ?? { rotulo: `${codigo.get(k) ?? '—'} - ${x.motivo || '(sem motivo)'}`, chave: k, partes: [0, 0] as [number, number] };
        if (x.tratativa === 'CANCELAR') v.partes[1]++;
        else v.partes[0]++;
        porMotivo.set(k, v);
      }
      const dados = [...porMotivo.values()];
      const reent = dados.reduce((a, x) => a + x.partes[0], 0);
      const canc = dados.reduce((a, x) => a + x.partes[1], 0);
      return (
        <RankingEmpilhado
          titulo="Ocorrências por motivo"
          sub={`${c.fd.length} ocorrência(s) em ${dados.length} motivo(s)`}
          cabecalho={['ID - Motivo', 'Ocorrências']}
          series={[
            { nome: `Reentregas (${reent})`, cor: 'var(--amarelo)' },
            { nome: `Cancelamentos (${canc})`, cor: 'var(--vermelho)' },
          ]}
          dados={dados}
          ordenarPorSerie={['Reentregas', 'Cancelamentos']}
          ordenarFiltra
          ajuda={AJUDA.motivos}
          inicial={10}
          preencherAltura
          impressao={c.impressao}
          expandir={(x, serie) => <NotasDoMotivo fd={c.fd} chaveMotivo={x.chave ?? ''} serie={serie} />}
        />
      );
    },
  },
  {
    id: 'dev.setor', aba: 'devolucoes', rotulo: 'Setor responsável e tratativa',
    render: ({ fd, motivos }) => {
      // Setor: barra dividida em reentregas e cancelamentos.
      const porSetor = new Map<string, [number, number]>();
      for (const x of fd) {
        const k = x.setor || '(sem setor)';
        const v = porSetor.get(k) ?? [0, 0];
        if (x.tratativa === 'CANCELAR') v[1]++;
        else v[0]++;
        porSetor.set(k, v);
      }
      // IDs de motivo de cada setor (catálogo), destacando os que tiveram ocorrência no período.
      const comOcorrencia = new Set(fd.map((x) => chave(x.motivo)));
      const idsPorSetor = new Map<string, { codigo: number | null; descricao: string; ativo: boolean }[]>();
      for (const m of motivos) {
        const l = idsPorSetor.get(m.setor) ?? [];
        l.push({ codigo: m.codigo, descricao: m.descricao, ativo: comOcorrencia.has(chave(m.descricao)) });
        idsPorSetor.set(m.setor, l);
      }
      const reent = fd.filter((x) => x.tratativa === 'REENTREGA').length;
      const canc = fd.filter((x) => x.tratativa === 'CANCELAR').length;
      const series = [
        { nome: 'Reentregas', cor: 'var(--amarelo)' },
        { nome: 'Cancelamentos', cor: 'var(--vermelho)' },
      ];
      return (
        <Painel titulo="Setor responsável" sub="Ocorrências e valores por setor">
          <BarrasDivididas grande series={series} dados={[...porSetor].map(([rotulo, partes]) => ({ rotulo, partes }))} />
          <ValoresPorSetor fd={fd} />

          <div className={s.idsSetor}>
            <h3 className="rotulo">IDs de motivo por setor</h3>
            {[...idsPorSetor]
              .sort((a, b) => b[1].length - a[1].length)
              .map(([setor, ids]) => (
                <div key={setor}>
                  <strong>{setor}</strong>
                  <span className="ids">
                    {ids
                      .sort((a, b) => (a.codigo ?? 999) - (b.codigo ?? 999))
                      .map((m) => (
                        <i key={m.descricao} data-ativo={m.ativo} title={`${m.codigo ?? '—'} - ${m.descricao}${m.ativo ? ' (com ocorrência no período)' : ''}`}>
                          {m.codigo ?? '—'}
                        </i>
                      ))}
                  </span>
                </div>
              ))}
            <span style={{ color: 'var(--texto-sec)', fontSize: 11 }}>Em destaque: IDs com ocorrência no período. Passe o mouse para ver o motivo.</span>
          </div>

          <div style={{ marginTop: 16 }} />
          <h3 className="rotulo" style={{ marginBottom: 6 }}>Tratativa</h3>
          <BarrasDivididas
            series={series}
            dados={[
              { rotulo: 'REENTREGA', partes: [reent, 0] },
              { rotulo: 'CANCELAR', partes: [0, canc] },
            ]}
          />
        </Painel>
      );
    },
  },
  {
    id: 'dev.andamento', aba: 'devolucoes', rotulo: 'Andamento das reentregas',
    render: (c) => {
      const ciclos = ciclosNF(c.devolucoesTodas, hojeIso(), { saidas: c.saidasNF, ultimaDataDevolucoes: c.ultimaDataDevolucoes });
      const nfs = [...new Set(c.fd.filter((x) => x.tratativa === 'REENTREGA').map((x) => x.nf))];
      const linhas = nfs.map((nf) => ciclos.get(nf)).filter((x): x is CicloNF => !!x);
      const porSit = (sit: SituacaoNF) => linhas.filter((x) => x.situacao === sit).length;
      const etapas = (n: number) => linhas.filter((x) => (n >= 3 ? x.tentativas.length >= 3 : x.tentativas.length === n)).length;
      const ind = indicadoresReentrega(linhas);
      const dias = (v: number | null) => (v === null ? '—' : v.toFixed(1).replace('.', ','));
      return (
        <Painel titulo="Andamento das reentregas" sub={`${linhas.length} NF(s) que foram para reentrega no período · tentativas contadas em todo o histórico`}>
          <Kpis>
            <Kpi rotulo="Dias até a entrega" ajuda={AJUDA.diasAteEntrega} valor={dias(ind.diasAteEntrega)} contexto={`média de ${fmtNum(ind.entregues)} NF(s) entregue(s) · dias de operação`} />
            <Kpi rotulo="Dias entre tentativas" ajuda={AJUDA.diasEntreTentativas} valor={dias(ind.diasEntreTentativas)} contexto={`média de ${fmtNum(ind.intervalos)} intervalo(s) · com ou sem sucesso`} />
            <Kpi rotulo="Entregue na 1ª reentrega" ajuda={AJUDA.naPrimeira} valor={ind.naPrimeira === null ? '—' : fmtPct(ind.naPrimeira, 0)} contexto="das NFs entregues" />
            <Kpi rotulo="Tentativas por NF entregue" ajuda={AJUDA.tentativasPorEntregue} valor={dias(ind.tentativasPorEntregue)} contexto="média, contando a que deu certo" />
          </Kpis>
          <div className={s.resumoAndamento}>
            <span>
              <Situacao s="em_andamento" /> {porSit('em_andamento')}
            </span>
            <span>
              <Situacao s="cancelada" /> {porSit('cancelada')}
              {linhas.some((x) => x.refaturada || x.malhaFina) && (
                <span title={`${AJUDA.refaturada} ${AJUDA.malhaFina}`}>
                  {' '}({linhas.filter((x) => x.refaturada).length} refaturada(s), {linhas.filter((x) => x.malhaFina).length} na malha fina)
                </span>
              )}
            </span>
            <span>
              <Situacao s="entregue" /> {porSit('entregue')}
              {linhas.some((x) => x.presumida) && <span title={AJUDA.presumida}> ({linhas.filter((x) => x.presumida).length} com *)</span>}
            </span>
            <span className={s.sepAndamento} />
            <span>
              1 tentativa: <strong>{etapas(1)}</strong>
            </span>
            <span>
              2 tentativas: <strong>{etapas(2)}</strong>
            </span>
            <span>
              3 ou mais: <strong>{etapas(3)}</strong>
            </span>
          </div>
          <T
            c={c}
            linhas={linhas}
            ordemInicial={{ coluna: 3, desc: true }}
            colunas={[
              { rotulo: 'NF', valor: (x) => x.nf, mono: true },
              { rotulo: 'Cliente', valor: (x) => x.cliente },
              { rotulo: 'Situação', valor: (x) => rotuloSituacao(x.situacao, x.presumida) + (x.malhaFina ? ' (malha fina)' : x.refaturada ? ' (refaturada)' : ''), render: (x) => (
                  <>
                    <Situacao s={x.situacao} presumida={x.presumida} />
                    {(x.malhaFina || x.refaturada) && <span style={{ color: 'var(--texto-sec)', fontSize: 11 }}> {x.malhaFina ? 'malha fina' : 'refaturada'}</span>}
                  </>
                ) },
              { rotulo: 'Tentativas', valor: (x) => x.tentativas.length, num: true },
              { rotulo: 'Dias em aberto', valor: (x) => x.diasEmAberto, num: true },
              { rotulo: '1ª devolução', valor: (x) => x.tentativas[0].data, render: (x) => fmtData(x.tentativas[0].data) },
              { rotulo: 'Última ocorrência', valor: (x) => x.tentativas[x.tentativas.length - 1].data, render: (x) => fmtData(x.tentativas[x.tentativas.length - 1].data) },
              { rotulo: 'Último motivo', valor: (x) => x.tentativas[x.tentativas.length - 1].motivo },
              {
                rotulo: 'Entrega',
                valor: (x) => x.entrega?.data ?? x.emRota?.data ?? '',
                render: (x) =>
                  x.entrega ? `${fmtData(x.entrega.data)}${x.presumida ? '*' : ''} · ${x.entrega.rota || x.entrega.idCarga}` : x.emRota ? `em rota ${fmtData(x.emRota.data)} · ${x.emRota.rota || x.emRota.idCarga}` : '—',
              },
            ]}
            expandir={(x) => <Etapas ciclo={x} motivos={c.motivos} />}
          />
        </Painel>
      );
    },
  },
  {
    id: 'dev.tabela', aba: 'devolucoes', rotulo: 'Registros de devoluções',
    render: (c) => <RegistrosDevolucoes c={c} />,
  },

  // ============================== VALES (conteúdo a definir pelo usuário)
  {
    id: 'vales.kpis', aba: 'vales', rotulo: 'Indicadores de vales',
    render: (c) => {
      const v = calcularVales(c);
      const ops = c.fe.length;
      const comVale = new Set(v.lista.filter((x) => x.idCarga).map((x) => `${x.data}|${x.idCarga}`)).size;
      return (
        <div className={s.kpisDuasLinhas}>
          <Kpis>
            <Kpi rotulo="Vales" ajuda={AJUDA.vale} valor={fmtNum(v.total)} contexto={`${fmtNum(new Set(v.lista.map((x) => x.data)).size)} dia(s)`} />
            <Kpi
              rotulo="Realizados"
              valor={v.total ? fmtPct(v.sim / v.total, 1) : '—'}
              eficiencia
              semaforo={v.total ? semaforo(v.sim / (v.sim + v.nao || 1)) : null}
              contexto={`${fmtNum(v.sim)} de ${fmtNum(v.total)} vales`}
              partes={[
                { rotulo: 'realizados', valor: v.sim, cor: 'var(--verde)' },
                { rotulo: 'não realizados', valor: v.nao, cor: 'var(--vermelho)' },
                { rotulo: 'reprogramados', valor: v.reprogramados, cor: 'var(--amarelo)' },
                { rotulo: 'sem retorno', valor: v.semRetorno, cor: 'var(--borda-forte)' },
              ]}
            />
            <Kpi rotulo="Não realizados" valor={fmtNum(v.nao)} semaforo={v.nao ? 'VERMELHO' : null} contexto="com motivo na planilha" />
            <Kpi rotulo="Reprogramados" ajuda={AJUDA.valeReprogramado} valor={fmtNum(v.reprogramados)} contexto="sem STATUS, voltaram em outro dia" />
            <Kpi rotulo="Sem retorno" valor={fmtNum(v.semRetorno)} contexto="sem STATUS e ainda não reapareceram" />
          </Kpis>
          <Kpis>
            <Kpi rotulo="Vales distintos" ajuda={AJUDA.valeDistinto} valor={fmtNum(v.distintos)} menor contexto={v.distintos ? `${(v.total / v.distintos).toFixed(2).replace('.', ',')} ida(s) por vale` : ''} />
            <Kpi rotulo="Resolvidos ao final" valor={v.distintos ? fmtPct(v.resolvidos / v.distintos, 0) : '—'} menor contexto={`${fmtNum(v.resolvidos)} vale(s) realizados nesta ida ou depois`} />
            <Kpi rotulo="Operações com vale" valor={fmtNum(comVale)} de={fmtNum(ops)} menor contexto="ligadas pela placa" />
            <Kpi rotulo="Vales por operação com vale" valor={comVale ? (v.lista.filter((x) => x.idCarga).length / comVale).toFixed(1).replace('.', ',') : '—'} menor />
            {(() => {
              // Mesma conta do Resumo: vales realizados ÷ vales levados nas operações do filtro (não entra na pontualidade & entrega oficial).
              const t = consolidar(c.fe);
              return (
                <Kpi
                  rotulo="Pontualidade & Entrega da entrega dos vales"
                  valor={fmtPct(t.eficienciaVales)}
                  eficiencia
                  menor
                  semaforo={semaforo(t.eficienciaVales)}
                  contexto={`${fmtNum(t.valesRealizados ?? 0)} de ${fmtNum(t.vales ?? 0)} vales nas operações`}
                />
              );
            })()}
          </Kpis>
        </div>
      );
    },
  },
  {
    id: 'vales.eficienciaRotas', aba: 'vales', rotulo: 'Pontualidade & Entrega das rotas com vale',
    render: (c) => {
      // Pontualidade & Entrega da entrega dos vales em cada rota que levou vale; ao lado, a pontualidade & entrega dos pedidos e a ponderada.
      const v = calcularVales(c);
      const rotas = [...v.porRota.values()].filter((r) => r.vales > 0);
      const dados: [string, number][] = rotas
        .map((r) => [r.rota, (r.sim / r.vales) * 100] as [string, number])
        .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0], 'pt-BR'));
      return (
        <Painel
          titulo="Pontualidade & Entrega das rotas com vale"
          sub={`${fmtNum(rotas.length)} rota(s) com vale, piores primeiro · barra = vales realizados ÷ vales levados · clique na rota para ver os vales`}
          ajuda={AJUDA.eficienciaComVales}
        >
          <Barras
            dados={dados}
            max={100}
            formatar={(n) => `${n.toFixed(0)}%`}
            cor={corEf}
            rotuloLargo
            inicial={10}
            impressao={c.impressao}
            expandir={(rota) => <ValesDaRota lista={v.lista.filter((x) => x.rotaOp === rota)} />}
            extra={(rota) => {
              const r = rotas.find((x) => x.rota === rota)!;
              return `${r.sim} de ${r.vales} vale(s) · pedidos ${fmtPct(eficiencia(r.realizadas, r.pedidos), 0)} · ponderada ${fmtPct(eficiencia(r.realizadas + r.sim, r.pedidos + r.vales), 0)}`;
            }}
          />
        </Painel>
      );
    },
  },
  { id: 'vales.comSem', aba: 'vales', rotulo: 'Pontualidade & Entrega: sem vale × com vale', render: (c) => <ComSemVale c={c} /> },
  {
    id: 'vales.alertas', aba: 'vales', rotulo: 'Alertas operacionais dos vales',
    /**
     * Só o que chama atenção (pedido de 23/11/2026):
     * 1. a pontualidade & entrega do período muda de faixa do semáforo por causa dos vales;
     * 2. rotas que mudam de faixa por causa dos vales;
     * 3. rotas com 2 ou mais vales não realizados (NÃO ou sem retorno);
     * 4. vales na 3ª ida ou mais;
     * 5. vales sem placa (não dá para saber a rota).
     */
    render: (c) => {
      const im = impactoVales(c);
      const v = calcularVales(c);
      const faixa = (e: number | null) => (e === null ? '—' : `${fmtPct(e)} (${(semaforo(e) ?? '').toLowerCase()})`);
      const naoFeitos = [...v.porRota.values()].map((r) => [r.rota, r.vales - r.sim] as const).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
      const reincidentes = v.lista.filter((x) => x.ida >= 3);
      const semPlaca = v.lista.filter((x) => !x.placa).length;
      const mudouGeral = im.geral.antes !== null && semaforo(im.geral.antes) !== semaforo(im.geral.depois);
      const nada = !mudouGeral && !im.mudaramFaixa.length && !naoFeitos.length && !reincidentes.length && !semPlaca;
      return (
        <Painel titulo="Alertas operacionais dos vales" sub="Peso dos vales (ponderada; a pontualidade & entrega oficial é só pedidos) e o que precisa de ação">
          {nada && <Alerta tipo="ok">Nenhum alerta de vales no filtro atual.</Alerta>}
          {mudouGeral && (
            <BlocoAlerta tipo="erro" titulo="Na ponderada, os vales mudam a faixa da pontualidade & entrega do período" destaque={`${fmtPct(im.geral.antes)} → ${fmtPct(im.geral.depois)}`}>
              <LinhasAlerta
                linhas={[
                  ['Só pedidos', faixa(im.geral.antes)],
                  ['Ponderada com os vales', faixa(im.geral.depois)],
                  ['Vales nas rotas', `${fmtNum(im.geral.vales)}, ${fmtNum(im.geral.valesRealizados)} realizados`],
                ]}
              />
            </BlocoAlerta>
          )}
          {im.mudaramFaixa.length > 0 && (
            <BlocoAlerta tipo="aviso" titulo="Rotas que mudam de faixa na ponderada com os vales" destaque={im.mudaramFaixa.length}>
              <LinhasAlerta linhas={im.mudaramFaixa.slice(0, 10).map((r) => [r.rota, `${fmtPct(r.antes)} → ${fmtPct(r.depois)} · ${r.vales} vale(s), ${r.valesRealizados} realizado(s)`])} />
            </BlocoAlerta>
          )}
          {naoFeitos.length > 0 && (
            <BlocoAlerta tipo="aviso" titulo="Rotas com vales não realizados (2 ou mais)" destaque={naoFeitos.length}>
              <LinhasAlerta linhas={naoFeitos.slice(0, 10).map(([r, n]) => [r, `${n} vale(s) sem realização`])} />
            </BlocoAlerta>
          )}
          {reincidentes.length > 0 && (
            <BlocoAlerta tipo="aviso" titulo="Vales na 3ª ida ou mais" destaque={reincidentes.length}>
              <LinhasAlerta linhas={reincidentes.slice(0, 10).map((x) => [`${x.codigo} · ${x.cliente}`, `${x.ida}ª ida em ${fmtData(x.data)} · ${statusVale(x)}`])} />
            </BlocoAlerta>
          )}
          {semPlaca > 0 && (
            <BlocoAlerta tipo="aviso" titulo="Vales sem placa: rota não informada pelo motorista" destaque={semPlaca}>
              <p style={{ fontSize: 12 }}>A placa não foi repassada para quem faz o controle, então a rota desses vales se perdeu. Eles ficam guardados e entram nos totais, mas sem rota específica.</p>
            </BlocoAlerta>
          )}
        </Painel>
      );
    },
  },
  {
    id: 'vales.impacto', aba: 'vales', rotulo: 'Impacto dos vales na pontualidade & entrega',
    render: (c) => {
      const im = impactoVales(c);
      const dados = im.rotas;
      return (
        <Painel
          titulo="Impacto dos vales na pontualidade & entrega"
          sub={`Período: ${fmtPct(im.geral.antes)} só pedidos (oficial) → ${fmtPct(im.geral.depois)} ponderada com os vales (${(im.geral.queda * 100).toFixed(2).replace('.', ',')} p.p.) · todas as ${fmtNum(dados.length)} rota(s) com vale, das que mais caem para as que menos caem`}
          ajuda={AJUDA.impactoVales}
        >
          <Barras
            dados={dados.map((r) => [r.rota, r.queda * 100])}
            formatar={(n) => `${n > 0.05 ? '−' : n < -0.05 ? '+' : ''}${Math.abs(n).toFixed(1).replace('.', ',')} p.p.`}
            cor={(n) => (n > 0 ? 'var(--vermelho)' : 'var(--verde)')}
            rotuloLargo
            inicial={10}
            impressao={c.impressao}
            extra={(rota) => {
              const r = dados.find((x) => x.rota === rota)!;
              return `${fmtPct(r.antes)} → ${fmtPct(r.depois)} · ${r.vales} vale(s), ${r.valesRealizados} realiz.`;
            }}
          />
        </Painel>
      );
    },
  },
  {
    id: 'vales.rotas', aba: 'vales', rotulo: 'Vales por rota',
    render: (c) => {
      const v = calcularVales(c);
      const linhas = [...v.porRota.values()];
      return (
        <Painel titulo="Vales por rota" sub="Pedidos e pontualidade & entrega da planilha diária, lado a lado com os vales que a rota levou" ajuda={AJUDA.eficienciaComVales}>
          <T
            c={c}
            linhas={linhas}
            ordemInicial={{ coluna: 1, desc: true }}
            colunas={[
              { rotulo: 'Rota', valor: (x) => x.rota },
              { rotulo: 'Vales', valor: (x) => x.vales, num: true },
              { rotulo: 'Realizados', valor: (x) => x.sim, num: true },
              { rotulo: 'Não realiz.', valor: (x) => x.nao, num: true },
              { rotulo: 'Reprog.', valor: (x) => x.reprog, num: true },
              { rotulo: 'Sem retorno', valor: (x) => x.vales - x.sim - x.nao - x.reprog, num: true },
              { rotulo: '% vales', valor: (x) => (x.vales ? x.sim / x.vales : 0), render: (x) => (x.vales ? fmtPct(x.sim / x.vales, 0) : '—'), num: true },
              { rotulo: 'Pedidos', valor: (x) => x.pedidos, num: true },
              { rotulo: 'P&E pedidos', valor: (x) => eficiencia(x.realizadas, x.pedidos) ?? 0, render: (x) => fmtPct(eficiencia(x.realizadas, x.pedidos)), num: true },
              {
                rotulo: 'Ponderada',
                valor: (x) => eficiencia(x.realizadas + x.sim, x.pedidos + x.vales) ?? 0,
                render: (x) => fmtPct(eficiencia(x.realizadas + x.sim, x.pedidos + x.vales)),
                num: true,
              },
            ]}
          />
        </Painel>
      );
    },
  },
  {
    id: 'vales.motivos', aba: 'vales', rotulo: 'Motivos dos vales não realizados',
    render: (c) => {
      const v = calcularVales(c);
      const porMotivo = new Map<string, number>();
      for (const x of v.lista) if (x.status === 'NÃO') porMotivo.set(grupoMotivoVale(x.motivo), (porMotivo.get(grupoMotivoVale(x.motivo)) ?? 0) + 1);
      return (
        <Painel titulo="Por que o vale não foi realizado" sub="Motivos da planilha agrupados (o texto original fica na tabela abaixo)">
          <Barras dados={[...porMotivo.entries()].sort((a, b) => b[1] - a[1])} rotuloLargo />
        </Painel>
      );
    },
  },
  {
    id: 'vales.motoristas', aba: 'vales', rotulo: 'Vales por motorista',
    render: (c) => {
      const v = calcularVales(c);
      const m = new Map<string, { n: number; sim: number }>();
      let semMotorista = 0;
      for (const x of v.lista) {
        if (!x.motorista) {
          semMotorista++;
          continue;
        }
        const k = x.motorista;
        const a = m.get(k) ?? { n: 0, sim: 0 };
        a.n++;
        if (x.status === 'SIM') a.sim++;
        m.set(k, a);
      }
      const dados = [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 15);
      return (
        <Painel titulo="Vales por motorista" sub="Os 15 que mais levaram vales · ao lado, quantos foram realizados">
          {/* A % de cada motorista é sobre TODOS os vales (inclusive os sem motorista), que só não aparecem como linha. */}
          <Barras
            dados={dados.map(([k, x]) => [k, x.n])}
            rotuloLargo
            extra={(k) => `${fmtPct(m.get(k)!.n / (v.total || 1), 0)} dos vales · ${m.get(k)!.sim} realiz. (${fmtPct(m.get(k)!.sim / m.get(k)!.n, 0)})`}
          />
          {semMotorista > 0 && (
            <div style={{ marginTop: 10 }}>
              <Alerta tipo="info">
                Parte dos vales não informa o motorista que efetuou: {fmtNum(semMotorista)} vale(s), {fmtPct(semMotorista / (v.total || 1), 0)} do total. Eles entram nos totais, mas não aparecem como linha.
              </Alerta>
            </div>
          )}
        </Painel>
      );
    },
  },
  {
    id: 'vales.tabela', aba: 'vales', rotulo: 'Registros de vales',
    render: (c) => {
      const v = calcularVales(c);
      return (
        <Painel titulo="Todos os vales" sub={`${v.total} vale(s) no filtro`}>
          <T
            c={c}
            linhas={v.lista}
            buscavel
            placeholderBusca="Buscar código, cliente, motorista, placa, rota ou motivo..."
            ordemInicial={{ coluna: 0, desc: true }}
            colunas={[
              { rotulo: 'Data', valor: (x) => x.data, render: (x) => fmtData(x.data) },
              { rotulo: 'Código', valor: (x) => x.codigo, mono: true },
              { rotulo: 'Cliente', valor: (x) => x.cliente },
              { rotulo: 'Rota', valor: (x) => x.rotaOp },
              { rotulo: 'Placa', valor: (x) => x.placa, mono: true },
              { rotulo: 'Motorista', valor: (x) => x.motorista },
              { rotulo: 'Ajudante', valor: (x) => x.ajudante },
              { rotulo: 'Ida', valor: (x) => x.ida, render: (x) => `${x.ida}ª`, num: true },
              { rotulo: 'Status', valor: (x) => statusVale(x) },
              { rotulo: 'Desfecho', valor: (x) => x.desfecho ?? 'em aberto', render: (x) => (x.desfecho === 'SIM' ? 'realizado' : x.desfecho === 'NÃO' && !x.proxima ? 'não realizado' : 'em aberto') },
              { rotulo: 'Motivo', valor: (x) => x.motivo },
              { rotulo: 'Tratativa', valor: (x) => x.tratativa },
            ]}
          />
        </Painel>
      );
    },
  },

// ============================== TRANSPORTADORAS (11/12/2026; docs/monitoramento/TRANSPORTADORAS.md)
  {
    id: 'transp.kpis', aba: 'transportadoras', rotulo: 'Indicadores de transportadoras',
    render: (c) => {
      const t = calcularTransportadoras(c);
      if (!t.disponivel) return <Alerta tipo="aviso">A tabela de valores das transportadoras ainda não está no banco (migração 0053).</Alerta>;
      const fora = t.resumo.filter((r) => r.transportadora !== 'CONECTA').reduce((a, r) => a + r.foraDaTabela, 0);
      const mudaram = t.linhas.filter((l) => l.transportadora && l.mudouDepois).length;
      return (
        <Kpis>
          <Kpi rotulo="Custo das transportadoras" ajuda={AJUDA.transpCusto} valor={fmtMoeda(t.totalTransportadoras)} cor="var(--vermelho)" menor contexto={`${fmtNum(t.romaneios)} romaneio(s) de ${fmtNum(t.resumo.filter((r) => r.transportadora !== 'CONECTA').length)} transportadora(s)`} />
          <Kpi rotulo="Ajudantes da Conecta" ajuda={AJUDA.transpConecta} valor={fmtMoeda(t.conecta?.total ?? 0)} cor="var(--vermelho)" menor contexto={`${fmtNum(t.conecta?.ajudantes ?? 0)} ajudante(s) × R$ 130`} />
          <Kpi rotulo="Total" valor={fmtMoeda(t.totalTransportadoras + (t.conecta?.total ?? 0))} cor="var(--vermelho)" menor contexto="transportadoras + Conecta" />
          <Kpi rotulo="Preço não padrão" ajuda={AJUDA.transpFora} valor={fmtNum(fora)} menor contexto={`romaneio(s) com situação específica · vale o valor do Fusion`} />
          <Kpi rotulo="Fusion mudou depois" ajuda={AJUDA.transpFusion} valor={fmtNum(mudaram)} menor contexto="romaneio(s) · a volta não entra" />
          <Kpi rotulo="Romaneios a conferir" valor={fmtNum(t.conferir)} cor={t.conferir ? 'var(--amarelo)' : 'var(--verde)'} menor contexto={t.romaneios ? `${fmtPct(t.conferir / t.romaneios, 0)} dos romaneios` : ''} />
        </Kpis>
      );
    },
  },
  {
    id: 'transp.barras', aba: 'transportadoras', rotulo: 'Custo por transportadora',
    visivel: (c) => calcularTransportadoras(c).disponivel,
    render: (c) => {
      const t = calcularTransportadoras(c);
      const total = t.totalTransportadoras + (t.conecta?.total ?? 0);
      const por = new Map(t.resumo.map((r) => [r.transportadora, r]));
      return (
        <Painel titulo="Custo por transportadora" sub="Valor do Fusion assim que o romaneio sai · Conecta = ajudantes × R$ 130">
          <Barras
            dados={t.resumo.map((r) => [r.transportadora, r.total])}
            formatar={fmtMoeda}
            cor={() => 'var(--vermelho)'}
            rotuloLargo
            extra={(k) => {
              const r = por.get(k)!;
              return `${total ? fmtPct(r.total / total, 0) : '—'} · ${fmtNum(r.romaneios)} romaneio(s)`;
            }}
          />
        </Painel>
      );
    },
  },
  {
    id: 'transp.tabela', aba: 'transportadoras', rotulo: 'Tabela por transportadora',
    visivel: (c) => calcularTransportadoras(c).disponivel,
    render: (c) => {
      const t = calcularTransportadoras(c);
      const m = (n: number) => fmtMoeda(n);
      return (
        <Painel titulo="Por transportadora" sub="Total = valor do Fusion assim que o romaneio sai · frete e ajudantes = como a tabela explica esse valor · preço não padrão = situação específica">
          <T
            c={c}
            linhas={t.resumo}
            ordemInicial={{ coluna: 6, desc: true }}
            colunas={[
              { rotulo: 'Transportadora', valor: (x) => x.transportadora },
              { rotulo: 'Romaneios', valor: (x) => x.romaneios, num: true },
              { rotulo: 'Frete', valor: (x) => x.frete, render: (x) => (x.transportadora === 'CONECTA' ? '' : m(x.frete)), num: true },
              { rotulo: 'Ajudantes', valor: (x) => x.ajudantes, num: true },
              { rotulo: 'Valor ajudantes', valor: (x) => x.valorAjudantes, render: (x) => m(x.valorAjudantes), num: true },
              { rotulo: 'Preço não padrão', valor: (x) => x.valorForaDaTabela, render: (x) => (x.foraDaTabela ? `${m(x.valorForaDaTabela)} (${x.foraDaTabela})` : ''), num: true },
              { rotulo: 'Total', valor: (x) => x.total, render: (x) => <strong>{m(x.total)}</strong>, num: true },
              { rotulo: 'Fusion hoje', valor: (x) => x.fusionHoje, render: (x) => (x.transportadora === 'CONECTA' ? '' : m(x.fusionHoje)), num: true },
              { rotulo: 'A conferir', valor: (x) => x.conferir, num: true },
            ]}
          />
        </Painel>
      );
    },
  },
  {
    id: 'transp.dia', aba: 'transportadoras', rotulo: 'Custo das transportadoras por dia',
    visivel: (c) => calcularTransportadoras(c).disponivel && new Set(c.fe.map((e) => e.data)).size > 1,
    render: (c) => {
      const t = calcularTransportadoras(c);
      const porDia = new Map<string, number>();
      for (const l of t.linhas) porDia.set(l.data, (porDia.get(l.data) ?? 0) + l.total + l.valorConecta);
      const dias = [...porDia.entries()].sort(([a], [b]) => a.localeCompare(b));
      return (
        <Painel titulo="Custo das transportadoras por dia" sub="Transportadoras (valor do Fusion assim que sai) + Conecta">
          <GraficoFinanceiroLinha rotulos={dias.map(([d]) => fmtData(d))} valores={dias.map(([, x]) => x)} rotulo="Custo" cor={COR.vermelho} />
        </Painel>
      );
    },
  },
  {
    id: 'transp.romaneios', aba: 'transportadoras', rotulo: 'Romaneios das transportadoras',
    visivel: (c) => calcularTransportadoras(c).disponivel,
    render: (c) => {
      const t = calcularTransportadoras(c);
      const linhas = t.linhas.filter((l) => l.transportadora || l.valorConecta);
      const m = (n: number | null) => (n === null ? '—' : fmtMoeda(n));
      return (
        <Painel titulo="Romaneios" sub={`${fmtNum(linhas.length)} romaneio(s) · clique para ver a equipe e o que conferir`}>
          <T
            c={c}
            linhas={linhas}
            buscavel
            placeholderBusca="Buscar romaneio, transportadora, veículo, rota ou ajudante..."
            ordemInicial={{ coluna: 0, desc: true }}
            expandir={(l) => <DetalheCustoRomaneio l={l} />}
            colunas={[
              { rotulo: 'Data', valor: (x) => x.data, render: (x) => fmtData(x.data) },
              { rotulo: 'Romaneio', valor: (x) => x.idCarga, mono: true },
              { rotulo: 'Transportadora', valor: (x) => x.transportadora ?? 'JAE' },
              { rotulo: 'Veículo', valor: (x) => x.tipoVeiculo ?? '' },
              { rotulo: 'Rota', valor: (x) => x.rota },
              { rotulo: 'Km', valor: (x) => x.km, render: (x) => (x.km === null ? '—' : fmtNum(Math.round(x.km))), num: true },
              { rotulo: 'Km extra', valor: (x) => (x.explicado ? x.kmExcedente : null), render: (x) => (!x.transportadora || !x.explicado ? '' : m(x.kmExcedente)), num: true },
              { rotulo: 'Ajud. cobrados', valor: (x) => x.valorAjudantes, render: (x) => (!x.transportadora ? '' : x.valorAjudantes === null ? '—' : x.ajudantesCobrados ? `${m(x.valorAjudantes)} (${x.ajudantesCobrados})` : m(0)), num: true },
              { rotulo: 'Valor', valor: (x) => x.total, render: (x) => (x.transportadora ? m(x.total) : ''), num: true },
              { rotulo: 'Tabela', valor: (x) => (x.explicado ? 'padrão' : 'não padrão'), render: (x) => (!x.transportadora ? '' : x.explicado ? 'padrão' : 'não padrão') },
              { rotulo: 'Conecta', valor: (x) => x.valorConecta, render: (x) => (x.valorConecta ? m(x.valorConecta) : ''), num: true },
              { rotulo: 'Fusion depois', valor: (x) => (x.mudouDepois ? x.fusionUltimo : null), render: (x) => (x.mudouDepois ? m(x.fusionUltimo) : ''), num: true },
              { rotulo: 'Conferir', valor: (x) => x.pontos.length, render: (x) => (x.pontos.length ? <span style={{ color: 'var(--amarelo)' }}>{x.pontos.length}</span> : ''), num: true },
            ]}
          />
        </Painel>
      );
    },
  },
  {
    id: 'transp.confirmar', aba: 'transportadoras', rotulo: 'Valores a confirmar',
    visivel: (c) => calcularTransportadoras(c).aConfirmar.length > 0,
    render: (c) => (
      <Painel titulo="Valores da tabela ainda a confirmar" sub="Usados só para explicar o valor do Fusion">
        {calcularTransportadoras(c).aConfirmar.map((x) => (
          <Alerta key={x} tipo="aviso">
            {x}
          </Alerta>
        ))}
      </Painel>
    ),
  },

  // ============================== FINANCEIRO (item 73, regra 51) — esboço inicial
  {
    id: 'fin.kpis', aba: 'financeiro', rotulo: 'Indicadores financeiros',
    render: (c) => {
      const f = calcularFinanceiro(c);
      const t = f.total;
      const realizadas = c.fe.reduce((a, e) => a + e.realizadas, 0);
      return (
        <div className={s.kpisDuasLinhas}>
          <Kpis>
            <Kpi rotulo="Entradas" ajuda={AJUDA.finEntradas} valor={fmtMoeda(t.entradas)} cor="var(--verde)" menor contexto={`valor das NFs entregues · ${fmtNum(f.opsComRomaneio)} de ${fmtNum(c.fe.length)} operações com romaneio`} />
            <Kpi rotulo="Frete (Fusion)" ajuda={AJUDA.finFrete} valor={fmtMoeda(t.frete)} cor="var(--vermelho)" menor contexto={f.opsSemFrete ? `${f.opsSemFrete} operação(ões) sem frete no Fusion` : 'todas as operações com frete'} />
            <Kpi rotulo="Custos da equipe" ajuda={AJUDA.finEquipe} valor={fmtMoeda(t.equipe)} cor="var(--vermelho)" menor contexto={`pedágio, estacionamento etc. · ${fmtNum(f.lancamentos)} lançamento(s)`} />
            <Kpi rotulo="Custo total" valor={fmtMoeda(t.custo)} cor="var(--vermelho)" menor contexto={t.entradas ? `${fmtPct(t.custo / t.entradas)} das entradas` : ''} />
            <Kpi rotulo="Valor líquido" ajuda={AJUDA.finLiquido} valor={fmtMoeda(t.liquido)} cor={t.liquido < 0 ? 'var(--vermelho)' : 'var(--verde)'} menor contexto="entradas − custo total" />
          </Kpis>
          <Kpis>
            {/* 01/12/2026: entrada média antes do custo médio (ticket médio em terceiro), % do custo sobre as
                entradas no fim; "custos sem rota definida" saiu daqui (continua no painel próprio). */}
            <Kpi rotulo="Entrada média por operação" valor={f.opsComRomaneio ? fmtMoeda(t.entradas / f.opsComRomaneio) : '—'} cor="var(--verde)" menor contexto={`entradas ÷ ${fmtNum(f.opsComRomaneio)} operações com romaneio`} />
            <Kpi rotulo="Custo médio por operação" valor={c.fe.length ? fmtMoeda(t.custo / c.fe.length) : '—'} menor contexto={`custo total ÷ ${fmtNum(c.fe.length)} operações`} />
            <Kpi rotulo="Ticket médio por pedido" valor={f.pedidosFusion ? fmtMoeda(t.entradas / f.pedidosFusion) : '—'} cor="var(--verde)" menor contexto="entradas ÷ pedidos nos romaneios" />
            <Kpi rotulo="Custo por pedido entregue" valor={realizadas ? fmtMoeda(t.custo / realizadas) : '—'} menor contexto={`${fmtNum(realizadas)} pedidos realizados (planilha)`} />
            <Kpi
              rotulo="Custo sobre as entradas"
              valor={t.entradas ? fmtPct(t.custo / t.entradas) : '—'}
              cor={t.entradas && t.custo > t.entradas ? 'var(--vermelho)' : undefined}
              menor
              contexto={t.entradas ? `custo total ÷ entradas · ${fmtMoeda(t.custo)} de ${fmtMoeda(t.entradas)}` : 'sem entradas no filtro'}
            />
          </Kpis>
        </div>
      );
    },
  },
  {
    id: 'fin.dia', aba: 'financeiro', rotulo: 'Financeiro por dia',
    visivel: (c) => new Set(c.fe.map((e) => e.data)).size > 1,
    render: (c) => {
      const f = calcularFinanceiro(c);
      const dias = [...f.porDia.entries()].sort(([a], [b]) => a.localeCompare(b));
      return (
        <Painel titulo="Entradas × custos por dia" sub="Entradas = valor das NFs entregues · custo total = frete + custos da equipe">
          <GraficoFinanceiroDias
            rotulos={dias.map(([d]) => fmtData(d))}
            entradas={dias.map(([, x]) => x.entradas)}
            custos={dias.map(([, x]) => x.custo)}
            liquido={dias.map(([, x]) => x.liquido)}
          />
        </Painel>
      );
    },
  },
  {
    // Um gráfico para cada (pedido de 24/11/2026): as faixas de valor são muito diferentes e o custo sumia na escala das entradas.
    id: 'fin.linhaEntradas', aba: 'financeiro', rotulo: 'Entradas no tempo (linha)',
    visivel: (c) => new Set(c.fe.map((e) => e.data)).size > 1,
    render: (c) => {
      const dias = [...calcularFinanceiro(c).porDia.entries()].sort(([a], [b]) => a.localeCompare(b));
      return (
        <Painel titulo="Entradas no tempo" sub="Valor das NFs entregues, dia a dia">
          <GraficoFinanceiroLinha rotulos={dias.map(([d]) => fmtData(d))} valores={dias.map(([, x]) => x.entradas)} rotulo="Entradas" cor={COR.verde} />
        </Painel>
      );
    },
  },
  {
    id: 'fin.linhaCustos', aba: 'financeiro', rotulo: 'Custo total no tempo (linha)',
    visivel: (c) => new Set(c.fe.map((e) => e.data)).size > 1,
    render: (c) => {
      const dias = [...calcularFinanceiro(c).porDia.entries()].sort(([a], [b]) => a.localeCompare(b));
      return (
        <Painel titulo="Custo total no tempo" sub="Frete + custos da equipe, dia a dia">
          <GraficoFinanceiroLinha rotulos={dias.map(([d]) => fmtData(d))} valores={dias.map(([, x]) => x.custo)} rotulo="Custo total" cor={COR.vermelho} />
        </Painel>
      );
    },
  },
  {
    id: 'fin.maiorCusto', aba: 'financeiro', rotulo: 'Rotas de maior custo',
    render: (c) => {
      const f = calcularFinanceiro(c);
      const linhas = [...f.porRota.values()].filter((x) => x.custo > 0).sort((a, b) => b.custo - a.custo);
      const por = new Map(linhas.map((x) => [x.rota, x]));
      return (
        <Painel titulo="Rotas de maior custo" sub={`Custo total (frete + equipe) de ${fmtNum(linhas.length)} rota(s) · ao lado, quanto representa das entradas da rota`}>
          <Barras
            dados={linhas.map((x) => [x.rota, x.custo])}
            formatar={fmtMoeda}
            cor={() => 'var(--vermelho)'}
            rotuloLargo
            inicial={10}
            impressao={c.impressao}
            extra={(rota) => {
              const x = por.get(rota)!;
              return x.entradas ? `${fmtPct(x.custo / x.entradas)} das entradas` : 'sem entradas';
            }}
          />
        </Painel>
      );
    },
  },
  {
    id: 'fin.picos', aba: 'financeiro', rotulo: 'Picos e pisos de ganho',
    // Só com mais de um dia (na visão diária não é necessário, 24/11/2026).
    visivel: (c) => new Set(c.fe.map((e) => e.data)).size > 1,
    render: (c) => {
      // Ganho = valor líquido (entradas − custo total), por dia.
      const f = calcularFinanceiro(c);
      const porDia = true;
      const itens: [string, number][] = porDia
        ? [...f.porDia.entries()].map(([d, x]) => [fmtData(d), x.liquido])
        : [...f.porRota.values()].map((x) => [x.rota, x.liquido]);
      const ord = [...itens].sort((a, b) => b[1] - a[1]);
      const n = Math.min(5, Math.ceil(ord.length / 2));
      const picos = ord.slice(0, n);
      const pisos = ord.slice(-n).reverse().filter((x) => !picos.includes(x));
      const media = itens.length ? itens.reduce((a, [, v]) => a + v, 0) / itens.length : 0;
      const cor = (v: number) => (v < 0 ? 'var(--vermelho)' : 'var(--verde)');
      const max = Math.max(1, ...itens.map(([, v]) => Math.abs(v)));
      const unidade = porDia ? 'dia' : 'rota';
      return (
        <Painel titulo="Picos e pisos de ganho" sub={`Valor líquido (entradas − custo total) por ${unidade} · média ${fmtMoeda(media)} por ${unidade}`}>
          {!itens.length ? (
            <div className={s.vazio}>Sem dados financeiros no filtro atual.</div>
          ) : (
            <>
              <span className="rotulo">{porDia ? 'Dias de maior ganho' : 'Rotas de maior ganho'}</span>
              <Barras dados={picos} formatar={fmtMoeda} cor={cor} max={max} rotuloLargo />
              {pisos.length > 0 && (
                <>
                  <span className="rotulo" style={{ display: 'block', marginTop: 12 }}>{porDia ? 'Dias de menor ganho' : 'Rotas de menor ganho'}</span>
                  <Barras dados={pisos} formatar={fmtMoeda} cor={cor} max={max} rotuloLargo />
                </>
              )}
            </>
          )}
        </Painel>
      );
    },
  },
  {
    id: 'fin.rotas', aba: 'financeiro', rotulo: 'Financeiro por rota',
    render: (c) => {
      const f = calcularFinanceiro(c);
      const linhas = [...f.porRota.values()];
      const m = (n: number) => fmtMoeda(n);
      return (
        <Painel titulo="Por rota" sub={`${linhas.length} rota(s) · custos da equipe sem rota definida ficam fora desta tabela`}>
          <T
            c={c}
            linhas={linhas}
            ordemInicial={{ coluna: 2, desc: true }}
            colunas={[
              { rotulo: 'Rota', valor: (x) => x.rota },
              { rotulo: 'Operações', valor: (x) => x.operacoes, num: true },
              { rotulo: 'Entradas', valor: (x) => x.entradas, render: (x) => m(x.entradas), num: true },
              { rotulo: 'Frete', valor: (x) => x.frete, render: (x) => m(x.frete), num: true },
              { rotulo: 'Equipe', valor: (x) => x.equipe, render: (x) => m(x.equipe), num: true },
              { rotulo: 'Custo total', valor: (x) => x.custo, render: (x) => m(x.custo), num: true },
              { rotulo: 'Líquido', valor: (x) => x.liquido, render: (x) => m(x.liquido), num: true },
              { rotulo: '% custo', valor: (x) => (x.entradas ? x.custo / x.entradas : 0), render: (x) => (x.entradas ? fmtPct(x.custo / x.entradas) : '—'), num: true },
            ]}
          />
        </Painel>
      );
    },
  },
  {
    id: 'fin.transportadoras', aba: 'financeiro', rotulo: 'Custo por transportadora',
    visivel: (c) => calcularTransportadoras(c).disponivel,
    render: (c) => {
      const t = calcularTransportadoras(c);
      const frete = calcularFinanceiro(c).total.frete;
      const total = t.totalTransportadoras + (t.conecta?.total ?? 0);
      const por = new Map(t.resumo.map((r) => [r.transportadora, r]));
      return (
        <Painel
          titulo="Custo por transportadora"
          ajuda={AJUDA.transpCusto}
          sub={`Transportadoras + Conecta: ${fmtMoeda(total)}${frete ? ` (${fmtPct(total / frete, 0)} do frete do Fusion, ${fmtMoeda(frete)})` : ''} · detalhe na aba Transportadoras`}
        >
          <Barras
            dados={t.resumo.map((r) => [r.transportadora, r.total])}
            formatar={fmtMoeda}
            cor={() => 'var(--vermelho)'}
            rotuloLargo
            extra={(k) => `${total ? fmtPct(por.get(k)!.total / total, 0) : '—'} do custo das transportadoras`}
          />
        </Painel>
      );
    },
  },
  {
    id: 'fin.pagamentos', aba: 'financeiro', rotulo: 'Entradas por forma de pagamento',
    render: (c) => {
      const chaves = new Set(c.fe.map((e) => `${e.data}|${e.idCarga}`));
      const porTipo = new Map<string, number>();
      for (const x of c.financeiro?.pagamentos ?? []) {
        if (!chaves.has(`${x.data}|${x.idCarga}`)) continue;
        // Pela sigla do Fusion (BLT, DEP, FAT, CAC, BON...), decisão de 23/11/2026.
        const t = x.tipo ?? 'Ainda não lido do Fusion';
        porTipo.set(t, (porTipo.get(t) ?? 0) + x.valor);
      }
      return (
        <Painel titulo="Entradas por forma de pagamento" sub={'"Tipo Pgto." de cada pedido no Fusion · NFs que voltaram no dia ficam fora'}>
          <Barras dados={[...porTipo.entries()].sort((a, b) => b[1] - a[1])} formatar={fmtMoeda} rotuloLargo />
        </Painel>
      );
    },
  },
  {
    id: 'fin.tipos', aba: 'financeiro', rotulo: 'Custos da equipe por tipo',
    render: (c) => {
      const f = calcularFinanceiro(c);
      const porTipo = new Map<string, number>();
      for (const x of f.custosEquipe) porTipo.set(x.tipo, (porTipo.get(x.tipo) ?? 0) + (x.utilizado ?? 0));
      return (
        <Painel titulo="Custos da equipe por tipo" sub="Planilha de custos diária · valor UTILIZADO">
          <Barras dados={[...porTipo.entries()].sort((a, b) => b[1] - a[1])} formatar={fmtMoeda} rotuloLargo />
        </Painel>
      );
    },
  },
  {
    id: 'fin.semRota', aba: 'financeiro', rotulo: 'Custos sem rota definida',
    render: (c) => {
      const f = calcularFinanceiro(c);
      return (
        <Painel titulo="Custos sem rota definida" sub="O nome na planilha de custos não casou com uma operação só do dia">
          <T
            c={c}
            linhas={f.semRota}
            ordemInicial={{ coluna: 0, desc: true }}
            colunas={[
              { rotulo: 'Data', valor: (x) => x.data, render: (x) => fmtData(x.data) },
              { rotulo: 'Pessoa', valor: (x) => x.pessoa },
              { rotulo: 'Tipo', valor: (x) => x.tipo },
              { rotulo: 'Utilizado', valor: (x) => x.utilizado ?? 0, render: (x) => (x.utilizado === null ? 'não informado' : fmtMoeda(x.utilizado)), num: true },
              { rotulo: 'Motivo', valor: (x) => (x.ligacao === 'ambiguo' ? 'nome em mais de uma rota' : 'fora da equipe do dia') },
            ]}
          />
        </Painel>
      );
    },
  },

  // ============================== REGISTROS
  {
    id: 'reg.tabela', aba: 'registros', rotulo: 'Tabela de operações',
    render: (c) => (
      <Painel titulo="Todas as operações" sub={`${c.fe.length} registro(s)`}>
        <T c={c} linhas={c.fe} buscavel placeholderBusca="Buscar rota, ajudante, veículo, ID..." colunas={[
          { rotulo: 'Data', valor: (e) => e.data, render: (e) => fmtData(e.data) },
          { rotulo: 'ID', valor: (e) => e.idCarga, mono: true },
          { rotulo: 'Veículo', valor: (e) => e.veiculo, mono: true },
          { rotulo: 'Motorista', valor: (e) => rotuloPessoa(e.motorista, e.transportadoras.motorista) },
          { rotulo: 'Ajudante', valor: (e) => rotuloPessoa(e.ajudante, e.transportadoras.ajudante) },
          { rotulo: 'Ajudante 2', valor: (e) => rotuloPessoa(e.ajudante2, e.transportadoras.ajudante2) },
          { rotulo: 'Rota', valor: (e) => e.rota },
          { rotulo: 'Pedidos', valor: (e) => e.pedidos, num: true },
          { rotulo: 'Realizadas', valor: (e) => e.realizadas, num: true },
          { rotulo: 'Cancel.', valor: (e) => e.cancelamento, num: true },
          { rotulo: 'Reent.', valor: (e) => e.reentrega, num: true },
          { rotulo: 'Pontualidade & Entrega', valor: (e) => e.eficiencia, render: (e) => fmtPct(e.eficiencia), num: true },
          { rotulo: 'Semáforo', valor: (e) => e.semaforo, render: (e) => <Sinal semaforo={e.semaforo} /> },
          { rotulo: 'Recebido por', valor: (e) => e.recebidoPor },
        ]} />
      </Painel>
    ),
  },
  {
    id: 'reg.avisos', aba: 'registros', rotulo: 'Avisos de qualidade do dado',
    render: (c) => (
      <Painel titulo="Qualidade do dado" sub={`${c.avisos.length} aviso(s) na última importação`}>
        <T c={c} linhas={c.avisos} porPagina={50} colunas={[
          { rotulo: 'Aba', valor: (a) => a.aba },
          { rotulo: 'Linha', valor: (a) => a.linha, num: true },
          { rotulo: 'Tipo', valor: (a) => a.tipo },
          { rotulo: 'Mensagem', valor: (a) => a.mensagem },
        ]} />
      </Painel>
    ),
  },
];

export const BLOCOS: Record<string, Bloco> = Object.fromEntries(B.map((b) => [b.id, b]));

export const ABAS: { id: Aba; rotulo: string }[] = [
  { id: 'resumo', rotulo: 'Resumo' },
  { id: 'dia', rotulo: 'Por dia' },
  { id: 'rotas', rotulo: 'Rotas' },
  { id: 'transportadoras', rotulo: 'Transportadoras' },
  { id: 'eficiencia', rotulo: 'Qualidade' },
  { id: 'equipe', rotulo: 'Equipe' },
  { id: 'devolucoes', rotulo: 'Devoluções' },
  { id: 'vales', rotulo: 'Vales' },
  { id: 'financeiro', rotulo: 'Financeiro' },
  { id: 'registros', rotulo: 'Registros' },
  { id: 'alertas', rotulo: 'Alertas' },
];

/**
 * Disposição dos blocos em cada aba. Cada item é:
 * - uma linha: 1 bloco (largura total) ou 2 (lado a lado);
 * - ou um par de COLUNAS com título e linha divisória (ex.: Motoristas | Ajudantes),
 *   cada coluna com seus blocos empilhados.
 */
export type Colunas = { titulos: [string, string]; esquerda: string[]; direita: string[] };
export type ItemLayout = string[] | Colunas;
const ehColunas = (x: ItemLayout): x is Colunas => !Array.isArray(x);

export const LAYOUT: Record<Aba, ItemLayout[]> = {
  resumo: [
    // Remodelado em 23/11/2026 (Resumo compartilhado diariamente): A indicadores, B rotas com NFs/entregues/ocorrências,
    // C motivos com setor, D pontualidade & entrega por rota compacta, E entrada × custo/frete, F vales. Alertas viram aba própria.
    ['resumo.kpis'],
    ['resumo.semaforoDia'], // só semanal/mensal
    ['resumo.eficienciaDia', 'resumo.pedidosDia'], // só semanal/mensal/histórico
    ['resumo.eficienciaRota'],
    ['resumo.retornos'],
    ['resumo.financeiro'], // valores | vales no mesmo quadro
    ['resumo.ocorrencias'], // só na visão diária (25/11/2026): cópia de "Registros de devoluções"
  ],
  alertas: [['alertas.operacionais']],
  dia: [['dia.evolucao'], ['dia.tabela']],
  eficiencia: [['efi.kpis'], ['efi.tempo'], ['efi.rotas'], ['efi.motivos'], ['efi.clientes'], ['efi.setor'], ['efi.tabela'], ['efi.registros']],
  // 11/12/2026: custo calculado pela tabela de valores; o do Fusion fica para conferência.
  transportadoras: [['transp.kpis'], ['transp.barras'], ['transp.tabela'], ['transp.dia'], ['transp.romaneios'], ['transp.confirmar']],
  rotas: [['rotas.kpis'], ['rotas.comSemVale'], ['rotas.eficienciaTempo', 'rotas.comSemValeTempo'], ['rotas.volume', 'rotas.eficiencia'], ['rotas.tabela'], ['rotas.retornos', 'rotas.recorrencia'], ['rotas.veiculos']],
  equipe: [
    ['equipe.kpis'],
    {
      titulos: ['Motoristas', 'Ajudantes'],
      // Ordem da revisão de 24/11/2026: operações (fora da visão de um dia), pedidos, pontualidade & entrega.
      esquerda: ['equipe.motOperacoes', 'equipe.motVolume', 'equipe.motEficiencia'],
      direita: ['equipe.ajuOperacoes', 'equipe.ajuVolume', 'equipe.ajuEficiencia'],
    },
    ['equipe.motTabela'],
    ['equipe.ajuTabela'],
  ],
  // Revisão de 24/11/2026: indicadores, mapeamento das reentregas, motivo e setor, devoluções no tempo (mensal), andamento, registros.
  devolucoes: [['dev.kpis'], ['dev.mapeamento'], ['dev.motivos', 'dev.setor'], ['dev.tempo'], ['dev.andamento'], ['dev.tabela']],
  // Revisão de 24/11/2026: indicadores, pontualidade & entrega das rotas com vale, comparativos com × sem vale, motivos/motoristas, registros e, por último, os alertas.
  vales: [['vales.kpis'], ['vales.eficienciaRotas'], ['vales.comSem'], ['vales.impacto'], ['vales.rotas'], ['vales.motivos', 'vales.motoristas'], ['vales.tabela'], ['vales.alertas']],
  // Revisão de 24/11/2026: indicadores, entradas × custos (barras e linha), rotas de maior custo e picos/pisos de ganho, pagamentos e tipos, tabelas.
  financeiro: [['fin.kpis'], ['fin.dia'], ['fin.linhaEntradas', 'fin.linhaCustos'], ['fin.maiorCusto', 'fin.picos'], ['fin.transportadoras'], ['fin.pagamentos', 'fin.tipos'], ['fin.rotas'], ['fin.semRota']],
  registros: [['reg.tabela'], ['reg.avisos']],
};

/** Todos os ids de bloco de uma aba, na ordem de exibição (esquerda antes da direita). */
export function idsDaAba(aba: Aba): string[] {
  return LAYOUT[aba].flatMap((x) => (ehColunas(x) ? [...x.esquerda, ...x.direita] : x));
}

/** Renderiza a disposição de uma aba. `incluir` filtra quais blocos aparecem (relatório). */
export function Linhas({ linhas, c, incluir, colunas = true }: { linhas: ItemLayout[]; c: Contexto; incluir?: Set<string>; colunas?: boolean }) {
  const mostra = (id: string) => (!incluir || incluir.has(id)) && (BLOCOS[id].visivel?.(c) ?? true);
  const bloco = (id: string) => (
    <div key={id} className={s.bloco} data-bloco={id}>
      {BLOCOS[id].render(c)}
    </div>
  );
  return (
    <>
      {linhas.map((item, i) => {
        if (ehColunas(item)) {
          const esq = item.esquerda.filter(mostra);
          const dir = item.direita.filter(mostra);
          if (!esq.length && !dir.length) return null;
          if (!colunas) {
            // Retrato (PDF): uma coluna depois da outra, cada uma com seu título.
            return (
              <div key={i} className={s.colunasEmpilhadas}>
                {esq.length > 0 && <h3 className={s.tituloColuna}>{item.titulos[0]}</h3>}
                {esq.map(bloco)}
                {dir.length > 0 && <h3 className={s.tituloColuna}>{item.titulos[1]}</h3>}
                {dir.map(bloco)}
              </div>
            );
          }
          // Regra de 24/11/2026 (DESIGN.md §7): blocos lado a lado com a mesma altura. Cada par (esquerda[i],
          // direita[i]) ocupa a MESMA linha da grade; em tela estreita, a ordem volta a ser coluna por coluna.
          const n = Math.max(esq.length, dir.length);
          const celula = (id: string | undefined, lado: 'esq' | 'dir', j: number) => (
            <div key={`${lado}-${j}`} className={s.colunaCel} data-lado={lado} style={{ ['--o' as string]: j + 1 }}>
              {id ? bloco(id) : null}
            </div>
          );
          return (
            <div key={i} className={s.colunas}>
              <div className={s.colunaCel} data-lado="esq" style={{ ['--o' as string]: 0 }}>
                <h3 className={s.tituloColuna}>{item.titulos[0]}</h3>
              </div>
              <div className={s.colunaCel} data-lado="dir" style={{ ['--o' as string]: 0 }}>
                <h3 className={s.tituloColuna}>{item.titulos[1]}</h3>
              </div>
              {Array.from({ length: n }, (_, j) => [celula(esq[j], 'esq', j), celula(dir[j], 'dir', j)])}
            </div>
          );
        }
        const ids = item.filter(mostra);
        if (!ids.length) return null;
        if (ids.length === 1 || !colunas) return ids.map(bloco);
        return (
          <div key={ids.join('+')} className={s.g2}>
            {ids.map(bloco)}
          </div>
        );
      })}
    </>
  );
}

/** Lista completa de motoristas ou ajudantes; o nome abre o pop-up com as operações da pessoa. */
function TabelaPessoas({ c, tipo, linhas }: { c: Contexto; tipo: 'motorista' | 'ajudante'; linhas: LinhaGrupo[] }) {
  // Ordem das colunas definida em 24/11/2026: operações, média, pedidos, realizados, reentrega, cancelados, vales, pontualidade & entrega.
  const colunas: Coluna<LinhaGrupo>[] = [
    { rotulo: tipo === 'motorista' ? 'Motorista' : 'Ajudante', valor: (l) => l.chave },
    { rotulo: 'Operações', valor: (l) => l.operacoes, num: true },
    { rotulo: 'Méd. ped.', valor: (l) => +(l.pedidos / l.operacoes).toFixed(1), num: true },
    { rotulo: 'Pedidos', valor: (l) => l.pedidos, num: true },
    { rotulo: 'Realizados', valor: (l) => l.realizadas, num: true },
    { rotulo: 'Reentrega', valor: (l) => l.reentrega, num: true },
    { rotulo: 'Cancelados', valor: (l) => l.cancelamento, num: true },
    { rotulo: 'Vales', valor: (l) => l.vales ?? 0, num: true },
    { rotulo: 'Vales realiz.', valor: (l) => l.valesRealizados ?? 0, num: true },
    { rotulo: 'Pontualidade & Entrega', valor: (l) => l.eficiencia, render: (l) => <EfCor v={l.eficiencia} />, num: true },
    { rotulo: 'Semáforo', valor: (l) => l.semaforo, render: (l) => <Sinal semaforo={l.semaforo} /> },
  ];
  if (c.abrirDetalhe) {
    const abrir = c.abrirDetalhe;
    colunas[0] = {
      ...colunas[0],
      render: (l) => (
        <button type="button" className={s.linkDia} onClick={() => abrir({ tipo, nome: l.chave })} title="Ver as operações em que participou">
          {l.chave}
        </button>
      ),
    };
  }
  return (
    <Painel
      titulo={tipo === 'motorista' ? 'Todos os motoristas' : 'Todos os ajudantes'}
      sub={`${linhas.length} pessoa(s)${c.abrirDetalhe ? ' · clique no nome para ver as operações' : ''}`}
    >
      <T c={c} linhas={linhas} ordemInicial={{ coluna: 3, desc: true }} colunas={colunas} />
    </Painel>
  );
}
