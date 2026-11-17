'use client';

/**
 * CATÁLOGO DE BLOCOS do dashboard.
 * Cada bloco é usado tanto na tela (abas) quanto no relatório PDF, garantindo números
 * idênticos nos dois (docs/RELATORIOS_PDF.md §1).
 */
import {
  CHAVE_VISAO,
  contar,
  FMT_PERIODO,
  fmtData,
  fmtMoeda,
  fmtNum,
  fmtPct,
  porGrupo,
  resumoDevolucoes,
  type LinhaGrupo,
  type Visao,
} from '@/lib/dados/agregacoes';
import type { Aviso, Devolucao, Entrega } from '@/lib/dados/tipos';
import { LIMITE_ATENCAO, META_EFICIENCIA } from '@/lib/regras/config';
import { consolidar, semaforo, type Semaforo } from '@/lib/regras/indicadores';
import { GraficoEficiencia, GraficoPedidosRealizadas } from './Graficos';
import { Tabela, type Coluna } from './Tabela';
import { Alerta, Barras, COR_SEMAFORO, Kpi, Kpis, Painel, Sinal } from './ui';
import s from './dashboard.module.css';

export interface Contexto {
  fe: Entrega[];
  fd: Devolucao[];
  visao: Visao;
  avisos: Aviso[];
  /** true no relatório PDF: tabelas sem busca/paginação/rolagem. */
  impressao?: boolean;
  /** Máx. de linhas por tabela no PDF (null = completa). */
  limiteLinhas?: number | null;
}

// ------------------------------------------------------------------ dados derivados (cache por filtro)
type Participacao = Entrega & { nome: string };
const cache = new WeakMap<Entrega[], ReturnType<typeof calcular>>();
function calcular(fe: Entrega[]) {
  const rotas = porGrupo(fe, (e) => e.rota);
  const participacoes: Participacao[] = fe.flatMap((e) => [e.ajudante, e.ajudante2].filter(Boolean).map((nome) => ({ ...e, nome })));
  const ajudantes = porGrupo(participacoes, (e) => (e as Participacao).nome);
  return { total: consolidar(fe), rotas, ajudantes, dias: porGrupo(fe, (e) => e.data).sort((a, b) => a.chave.localeCompare(b.chave)) };
}
function d(fe: Entrega[]) {
  let r = cache.get(fe);
  if (!r) cache.set(fe, (r = calcular(fe)));
  return r;
}

const corEf = (v: number) => COR_SEMAFORO[semaforo(v / 100) ?? 'VERMELHO'].cor;
const pctBarra = (v: number) => `${v.toFixed(1).replace('.', ',')}%`;
const contSem = (fe: Entrega[], x: Semaforo) => fe.filter((e) => e.semaforo === x).length;

const colGrupo = (rotulo: string, extra: Coluna<LinhaGrupo>[] = []): Coluna<LinhaGrupo>[] => [
  { rotulo, valor: (l) => l.chave },
  { rotulo: 'Operações', valor: (l) => l.operacoes, num: true },
  ...extra,
  { rotulo: 'Pedidos', valor: (l) => l.pedidos, num: true },
  { rotulo: 'Realizadas', valor: (l) => l.realizadas, num: true },
  { rotulo: 'Cancel.', valor: (l) => l.cancelamento, num: true },
  { rotulo: 'Reent.', valor: (l) => l.reentrega, num: true },
  { rotulo: 'Retornos', valor: (l) => l.retornos, num: true },
  { rotulo: 'Eficiência', valor: (l) => l.eficiencia, render: (l) => fmtPct(l.eficiencia), num: true },
  { rotulo: 'Semáforo', valor: (l) => l.semaforo, render: (l) => <Sinal semaforo={l.semaforo} /> },
];

function T<L>(props: { c: Contexto; linhas: L[]; colunas: Coluna<L>[]; ordemInicial?: { coluna: number; desc: boolean }; buscavel?: boolean; placeholderBusca?: string; porPagina?: number }) {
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
    />
  );
}

// ------------------------------------------------------------------ catálogo
export type Aba = 'resumo' | 'dia' | 'rotas' | 'equipe' | 'devolucoes' | 'registros';

export interface Bloco {
  id: string;
  aba: Aba;
  rotulo: string;
  render: (c: Contexto) => React.ReactNode;
}

const B: Bloco[] = [
  // ============================== RESUMO
  {
    id: 'resumo.kpis', aba: 'resumo', rotulo: 'Indicadores principais',
    render: ({ fe, fd }) => {
      const t = d(fe).total;
      const dev = resumoDevolucoes(fd);
      return (
        <Kpis>
          <Kpi rotulo="Pedidos" valor={fmtNum(t.pedidos)} contexto={`${t.operacoes} operações`} />
          <Kpi rotulo="Realizadas" valor={fmtNum(t.realizadas)} contexto={`${fmtPct(t.eficiencia)} do total`} />
          {/* Excel: cancelamentos/reentregas do painel = NFs da base de devoluções (REGRAS §3.1) */}
          <Kpi rotulo="Retornos" valor={fmtNum(t.retornos)} contexto={`${dev.cancelamentos} cancelamento(s) · ${dev.reentregas} reentrega(s)`} />
          <Kpi rotulo="Eficiência" valor={fmtPct(t.eficiencia)} semaforo={t.semaforo} contexto={t.semaforo ? <Sinal semaforo={t.semaforo} /> : '—'} />
          <Kpi rotulo="Rotas operadas" valor={new Set(fe.map((e) => e.rota)).size} contexto={`${new Set(fe.map((e) => e.data)).size} dia(s)`} />
        </Kpis>
      );
    },
  },
  {
    id: 'resumo.semaforo', aba: 'resumo', rotulo: 'Contagem por semáforo',
    render: ({ fe }) => (
      <div className={s.semaforos}>
        {(['VERDE', 'AMARELO', 'VERMELHO'] as Semaforo[]).map((x) => (
          <div key={x} className={s.semaforoCel} style={{ borderLeftColor: COR_SEMAFORO[x].cor, background: COR_SEMAFORO[x].bg }}>
            <span className={s.semaforoNum} style={{ color: COR_SEMAFORO[x].cor }}>{contSem(fe, x)}</span>
            <span>
              <Sinal semaforo={x} />
              <span style={{ display: 'block', fontSize: 12, color: 'var(--texto-sec)' }}>
                {{ VERDE: 'Eficiência ≥ 98%', AMARELO: '95% a 97,99%', VERMELHO: 'Abaixo de 95%' }[x]}
              </span>
            </span>
          </div>
        ))}
      </div>
    ),
  },
  {
    id: 'resumo.volume', aba: 'resumo', rotulo: 'Volume por período',
    render: ({ fe, visao }) => {
      const p = porGrupo(fe, (e) => e[CHAVE_VISAO[visao]]).sort((a, b) => a.chave.localeCompare(b.chave));
      return (
        <Painel titulo="Volume por período" sub={`${p.length} período(s)`}>
          <GraficoPedidosRealizadas rotulos={p.map((x) => FMT_PERIODO[visao](x.chave))} pedidos={p.map((x) => x.pedidos)} realizadas={p.map((x) => x.realizadas)} />
        </Painel>
      );
    },
  },
  {
    id: 'resumo.eficiencia', aba: 'resumo', rotulo: 'Eficiência por período',
    render: ({ fe, visao }) => {
      const p = porGrupo(fe, (e) => e[CHAVE_VISAO[visao]]).sort((a, b) => a.chave.localeCompare(b.chave));
      return (
        <Painel titulo="Eficiência por período">
          <GraficoEficiencia rotulos={p.map((x) => FMT_PERIODO[visao](x.chave))} valores={p.map((x) => x.eficiencia)} />
        </Painel>
      );
    },
  },
  {
    id: 'resumo.topRotas', aba: 'resumo', rotulo: 'Top rotas por volume',
    render: ({ fe }) => (
      <Painel titulo="Top rotas por volume" sub="Pedidos">
        <Barras dados={[...d(fe).rotas].sort((a, b) => b.pedidos - a.pedidos).slice(0, 12).map((r) => [r.chave, r.pedidos])} />
      </Painel>
    ),
  },
  {
    id: 'resumo.alertas', aba: 'resumo', rotulo: 'Alertas operacionais',
    render: ({ fe, fd }) => {
      const t = d(fe).total;
      const dev = resumoDevolucoes(fd);
      const vermelhas = fe.filter((e) => e.semaforo === 'VERMELHO');
      const nAm = contSem(fe, 'AMARELO');
      const diverge = fd.length > 0 && (dev.cancelamentos !== t.cancelamento || dev.reentregas !== t.reentrega);
      return (
        <Painel titulo="Alertas operacionais">
          {t.eficiencia !== null && t.eficiencia < LIMITE_ATENCAO && <Alerta tipo="erro">Eficiência do período em {fmtPct(t.eficiencia)}, abaixo de 95%. Verificar retornos.</Alerta>}
          {vermelhas.length > 0 && (
            <Alerta tipo="erro">
              {vermelhas.length} operação(ões) em VERMELHO: {vermelhas.map((e) => `${e.rota} (${fmtPct(e.eficiencia)})`).join(', ')}.
            </Alerta>
          )}
          {nAm > 0 && <Alerta tipo="aviso">{nAm} operação(ões) em AMARELO, entre 95% e 97,99%.</Alerta>}
          {fd.length > 0 && <Alerta tipo="aviso">{fd.length} ocorrência(s) de devolução/reentrega no período.</Alerta>}
          {diverge && (
            <Alerta tipo="info">
              Conferência entre bases: a base de devoluções tem {dev.cancelamentos} cancelamento(s) e {dev.reentregas} reentrega(s); as colunas da BASE_DIARIA somam{' '}
              {t.cancelamento} e {t.reentrega}. O painel segue a base de devoluções, como o Excel.
            </Alerta>
          )}
          {t.eficiencia !== null && t.eficiencia >= META_EFICIENCIA && <Alerta tipo="ok">Eficiência de {fmtPct(t.eficiencia)}: meta JAE de 98% atingida.</Alerta>}
          {!fe.length && <Alerta tipo="info">Nenhuma operação no filtro atual.</Alerta>}
        </Painel>
      );
    },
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
            { rotulo: 'Data', valor: (x) => x.chave, render: (x) => fmtData(x.chave) },
            { rotulo: 'Rotas', valor: (x) => rotasDia(x.chave), num: true },
            { rotulo: 'Pedidos', valor: (x) => x.pedidos, num: true },
            { rotulo: 'Realizadas', valor: (x) => x.realizadas, num: true },
            { rotulo: 'Retornos', valor: (x) => x.retornos, num: true },
            { rotulo: 'Eficiência', valor: (x) => x.eficiencia, render: (x) => fmtPct(x.eficiencia), num: true },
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
      const rotas = d(fe).rotas;
      const top = [...rotas].sort((a, b) => b.pedidos - a.pedidos)[0];
      const comRet = rotas.filter((r) => r.retornos > 0);
      const abaixo = rotas.filter((r) => r.eficiencia !== null && r.eficiencia < LIMITE_ATENCAO);
      const ped = rotas.reduce((a, r) => a + r.pedidos, 0);
      return (
        <Kpis>
          <Kpi rotulo="Rotas distintas" valor={rotas.length} contexto={`${fe.length} operações`} />
          <Kpi rotulo="Maior volume" valor={top?.chave ?? '—'} menor contexto={top ? `${top.pedidos} pedidos` : ''} />
          <Kpi rotulo="Com retorno" valor={comRet.length} contexto={`${comRet.reduce((a, r) => a + r.retornos, 0)} retornos`} />
          <Kpi rotulo="Abaixo de 95%" valor={abaixo.length} semaforo={abaixo.length ? 'VERMELHO' : 'VERDE'} contexto={abaixo.map((r) => r.chave).join(', ') || 'Nenhuma'} />
          <Kpi rotulo="Média pedidos/rota" valor={rotas.length ? (ped / rotas.length).toFixed(1).replace('.', ',') : '—'} />
        </Kpis>
      );
    },
  },
  {
    id: 'rotas.volume', aba: 'rotas', rotulo: 'Top 15 rotas por volume',
    render: ({ fe }) => (
      <Painel titulo="Volume: top 15 rotas" sub="Pedidos">
        <Barras dados={[...d(fe).rotas].sort((a, b) => b.pedidos - a.pedidos).slice(0, 15).map((r) => [r.chave, r.pedidos])} />
      </Painel>
    ),
  },
  {
    id: 'rotas.eficiencia', aba: 'rotas', rotulo: 'Eficiência por rota',
    render: ({ fe }) => (
      <Painel titulo="Eficiência por rota" sub="Das menores para as maiores · cor = semáforo">
        <Barras
          dados={d(fe).rotas.filter((r) => r.eficiencia !== null).sort((a, b) => a.eficiencia! - b.eficiencia!).slice(0, 15).map((r) => [r.chave, r.eficiencia! * 100])}
          formatar={pctBarra} cor={corEf} max={100}
        />
      </Painel>
    ),
  },
  {
    id: 'rotas.tabela', aba: 'rotas', rotulo: 'Tabela de rotas',
    render: (c) => (
      <Painel titulo="Todas as rotas" sub={`${d(c.fe).rotas.length} rota(s)`}>
        <T c={c} linhas={d(c.fe).rotas} colunas={colGrupo('Rota')} ordemInicial={{ coluna: 3, desc: true }} />
      </Painel>
    ),
  },

  // ============================== EQUIPE
  {
    id: 'equipe.kpis', aba: 'equipe', rotulo: 'Indicadores da equipe',
    render: ({ fe }) => {
      const ajs = d(fe).ajudantes;
      const top = [...ajs].sort((a, b) => b.pedidos - a.pedidos)[0];
      const abaixo = ajs.filter((a) => a.eficiencia !== null && a.eficiencia < LIMITE_ATENCAO);
      const dupla = fe.filter((e) => e.ajudante2).length;
      return (
        <Kpis>
          <Kpi rotulo="Ajudantes ativos" valor={ajs.length} contexto={`${fe.length} operações`} />
          <Kpi rotulo="Maior volume" valor={top?.chave ?? '—'} menor contexto={top ? `${top.pedidos} pedidos` : ''} />
          <Kpi rotulo="Pedidos atendidos" valor={fmtNum(fe.reduce((a, e) => a + e.pedidos, 0))} contexto="Soma das operações" />
          <Kpi rotulo="Abaixo de 95%" valor={abaixo.length} semaforo={abaixo.length ? 'VERMELHO' : 'VERDE'} contexto={abaixo.map((a) => a.chave).join(', ') || 'Nenhum'} />
          <Kpi rotulo="Operações em dupla" valor={dupla} contexto={fe.length ? `${fmtPct(dupla / fe.length, 0)} das operações` : ''} />
        </Kpis>
      );
    },
  },
  {
    id: 'equipe.volume', aba: 'equipe', rotulo: 'Ranking por volume',
    render: ({ fe }) => (
      <Painel titulo="Ranking por volume" sub="Pedidos (operações em dupla contam para os dois)">
        <Barras dados={[...d(fe).ajudantes].sort((a, b) => b.pedidos - a.pedidos).slice(0, 15).map((a) => [a.chave, a.pedidos])} />
      </Painel>
    ),
  },
  {
    id: 'equipe.eficiencia', aba: 'equipe', rotulo: 'Ranking por eficiência',
    render: ({ fe }) => (
      <Painel titulo="Ranking por eficiência" sub="Das menores para as maiores · cor = semáforo">
        <Barras
          dados={d(fe).ajudantes.filter((a) => a.eficiencia !== null).sort((a, b) => a.eficiencia! - b.eficiencia! || a.pedidos - b.pedidos).slice(0, 15).map((a) => [a.chave, a.eficiencia! * 100])}
          formatar={pctBarra} cor={corEf} max={100}
        />
      </Painel>
    ),
  },
  {
    id: 'equipe.tabela', aba: 'equipe', rotulo: 'Tabela de ajudantes',
    render: (c) => (
      <Painel titulo="Todos os ajudantes" sub={`${d(c.fe).ajudantes.length} pessoa(s)`}>
        <T c={c} linhas={d(c.fe).ajudantes} ordemInicial={{ coluna: 3, desc: true }}
          colunas={colGrupo('Ajudante', [{ rotulo: 'Méd. ped./op.', valor: (l) => +(l.pedidos / l.operacoes).toFixed(1), num: true }])} />
      </Painel>
    ),
  },

  // ============================== DEVOLUÇÕES
  {
    id: 'dev.kpis', aba: 'devolucoes', rotulo: 'Indicadores de devoluções',
    render: ({ fd }) => {
      const r = resumoDevolucoes(fd);
      return (
        <Kpis>
          <Kpi rotulo="Ocorrências" valor={r.total} contexto={`${r.clientes} cliente(s)`} />
          <Kpi rotulo="Reentregas" valor={r.reentregas} contexto={r.total ? `${fmtPct(r.reentregas / r.total, 0)} das ocorrências` : ''} />
          <Kpi rotulo="Cancelamentos" valor={r.cancelamentos} contexto={r.total ? `${fmtPct(r.cancelamentos / r.total, 0)} das ocorrências` : ''} />
          <Kpi rotulo="Valor em risco" valor={fmtMoeda(r.valor)} menor contexto="Soma do valor das NFs" />
          <Kpi rotulo="Destinos afetados" valor={r.rotas} contexto="Coluna ROTA da base de devoluções" />
        </Kpis>
      );
    },
  },
  {
    id: 'dev.motivos', aba: 'devolucoes', rotulo: 'Motivos de devolução',
    render: ({ fd }) => (
      <Painel titulo="Motivos de devolução" sub="Ocorrências">
        <Barras dados={contar(fd, (x) => x.motivo).slice(0, 12)} />
      </Painel>
    ),
  },
  {
    id: 'dev.setor', aba: 'devolucoes', rotulo: 'Setor e tratativa',
    render: ({ fd }) => (
      <Painel titulo="Setor responsável" sub="Ocorrências">
        <Barras dados={contar(fd, (x) => x.setor)} cor={() => 'var(--jae-cinza)'} />
        <div style={{ marginTop: 16 }} />
        <h3 className="rotulo" style={{ marginBottom: 8 }}>Tratativa</h3>
        <Barras dados={contar(fd, (x) => x.tratativa ?? '')} cor={() => 'var(--teal-900)'} />
      </Painel>
    ),
  },
  {
    id: 'dev.tabela', aba: 'devolucoes', rotulo: 'Tabela de devoluções',
    render: (c) => (
      <Painel titulo="Registros de devoluções" sub={`${c.fd.length} registro(s)`}>
        <T c={c} linhas={c.fd} buscavel placeholderBusca="Buscar cliente, NF, destino, motivo..." ordemInicial={{ coluna: 0, desc: true }} colunas={[
          { rotulo: 'Data', valor: (x) => x.data, render: (x) => fmtData(x.data) },
          { rotulo: 'NF', valor: (x) => x.nf, mono: true },
          { rotulo: 'Cliente', valor: (x) => x.cliente },
          { rotulo: 'Destino', valor: (x) => x.rota },
          { rotulo: 'Motivo', valor: (x) => x.motivo },
          { rotulo: 'Setor', valor: (x) => x.setor },
          { rotulo: 'Tratativa', valor: (x) => x.tratativa },
          { rotulo: 'Valor NF', valor: (x) => x.valor, render: (x) => fmtMoeda(x.valor), num: true },
          { rotulo: 'Observação', valor: (x) => x.observacao },
        ]} />
      </Painel>
    ),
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
          { rotulo: 'Motorista', valor: (e) => e.motorista },
          { rotulo: 'Ajudante', valor: (e) => e.ajudante },
          { rotulo: 'Ajudante 2', valor: (e) => e.ajudante2 },
          { rotulo: 'Rota', valor: (e) => e.rota },
          { rotulo: 'Pedidos', valor: (e) => e.pedidos, num: true },
          { rotulo: 'Realizadas', valor: (e) => e.realizadas, num: true },
          { rotulo: 'Cancel.', valor: (e) => e.cancelamento, num: true },
          { rotulo: 'Reent.', valor: (e) => e.reentrega, num: true },
          { rotulo: 'Eficiência', valor: (e) => e.eficiencia, render: (e) => fmtPct(e.eficiencia), num: true },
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
  { id: 'equipe', rotulo: 'Equipe' },
  { id: 'devolucoes', rotulo: 'Devoluções' },
  { id: 'registros', rotulo: 'Registros' },
];

/** Disposição dos blocos em cada aba: cada linha tem 1 bloco (largura total) ou 2 (lado a lado). */
export const LAYOUT: Record<Aba, string[][]> = {
  resumo: [['resumo.kpis'], ['resumo.semaforo'], ['resumo.volume', 'resumo.eficiencia'], ['resumo.topRotas', 'resumo.alertas']],
  dia: [['dia.evolucao'], ['dia.tabela']],
  rotas: [['rotas.kpis'], ['rotas.volume', 'rotas.eficiencia'], ['rotas.tabela']],
  equipe: [['equipe.kpis'], ['equipe.volume', 'equipe.eficiencia'], ['equipe.tabela']],
  devolucoes: [['dev.kpis'], ['dev.motivos', 'dev.setor'], ['dev.tabela']],
  registros: [['reg.tabela'], ['reg.avisos']],
};

/** Renderiza linhas de blocos. `incluir` filtra quais blocos aparecem (relatório). */
export function Linhas({ linhas, c, incluir, colunas = true }: { linhas: string[][]; c: Contexto; incluir?: Set<string>; colunas?: boolean }) {
  return (
    <>
      {linhas.map((linha) => {
        const ids = incluir ? linha.filter((id) => incluir.has(id)) : linha;
        if (!ids.length) return null;
        if (ids.length === 1 || !colunas) {
          return ids.map((id) => (
            <div key={id} className={s.bloco} data-bloco={id}>
              {BLOCOS[id].render(c)}
            </div>
          ));
        }
        return (
          <div key={ids.join('+')} className={s.g2}>
            {ids.map((id) => (
              <div key={id} className={s.bloco} data-bloco={id}>
                {BLOCOS[id].render(c)}
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
}
