'use client';

import { useMemo } from 'react';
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
  { rotulo: 'Eficiência', valor: (l) => l.eficiencia, render: (l) => fmtPct(l.eficiencia), num: true },
  { rotulo: 'Semáforo', valor: (l) => l.semaforo, render: (l) => <Sinal semaforo={l.semaforo} /> },
];

// ===================================================================== RESUMO
export function AbaResumo({ fe, fd, visao }: { fe: Entrega[]; fd: Devolucao[]; visao: Visao }) {
  const t = consolidar(fe);
  const cont = (x: Semaforo) => fe.filter((e) => e.semaforo === x).length;
  const periodos = porGrupo(fe, (e) => e[CHAVE_VISAO[visao]]).sort((a, b) => a.chave.localeCompare(b.chave));
  const rotulos = periodos.map((p) => FMT_PERIODO[visao](p.chave));
  const topRotas = porGrupo(fe, (e) => e.rota).sort((a, b) => b.pedidos - a.pedidos).slice(0, 12);
  const vermelhas = fe.filter((e) => e.semaforo === 'VERMELHO');
  const nAmarelo = cont('AMARELO');
  // Excel: CANCELAMENTOS / REENTREGAS do painel = NFs da base de devoluções por tratativa (REGRAS §3.1).
  const dev = resumoDevolucoes(fd);
  const divergeBases = fd.length > 0 && (dev.cancelamentos !== t.cancelamento || dev.reentregas !== t.reentrega);

  return (
    <>
      <Kpis>
        <Kpi rotulo="Pedidos" valor={fmtNum(t.pedidos)} contexto={`${t.operacoes} operações`} />
        <Kpi rotulo="Realizadas" valor={fmtNum(t.realizadas)} contexto={`${fmtPct(t.eficiencia)} do total`} />
        <Kpi rotulo="Retornos" valor={fmtNum(t.retornos)} contexto={`${dev.cancelamentos} cancelamento(s) · ${dev.reentregas} reentrega(s)`} />
        <Kpi rotulo="Eficiência" valor={fmtPct(t.eficiencia)} semaforo={t.semaforo} contexto={t.semaforo ? <Sinal semaforo={t.semaforo} /> : '—'} />
        <Kpi rotulo="Rotas operadas" valor={new Set(fe.map((e) => e.rota)).size} contexto={`${new Set(fe.map((e) => e.data)).size} dia(s)`} />
      </Kpis>

      <div className={s.semaforos}>
        {(['VERDE', 'AMARELO', 'VERMELHO'] as Semaforo[]).map((x) => (
          <div key={x} className={s.semaforoCel} style={{ borderLeftColor: COR_SEMAFORO[x].cor, background: COR_SEMAFORO[x].bg }}>
            <span className={s.semaforoNum} style={{ color: COR_SEMAFORO[x].cor }}>{cont(x)}</span>
            <span>
              <Sinal semaforo={x} />
              <span style={{ display: 'block', fontSize: 12, color: 'var(--texto-sec)' }}>
                {{ VERDE: 'Eficiência ≥ 98%', AMARELO: '95% a 97,99%', VERMELHO: 'Abaixo de 95%' }[x]}
              </span>
            </span>
          </div>
        ))}
      </div>

      <div className={s.g2}>
        <Painel titulo="Volume por período" sub={`${rotulos.length} período(s)`}>
          <GraficoPedidosRealizadas rotulos={rotulos} pedidos={periodos.map((p) => p.pedidos)} realizadas={periodos.map((p) => p.realizadas)} />
        </Painel>
        <Painel titulo="Eficiência por período">
          <GraficoEficiencia rotulos={rotulos} valores={periodos.map((p) => p.eficiencia)} />
        </Painel>
      </div>

      <div className={s.g2}>
        <Painel titulo="Top rotas por volume" sub="Pedidos">
          <Barras dados={topRotas.map((r) => [r.chave, r.pedidos])} />
        </Painel>
        <Painel titulo="Alertas operacionais">
          {t.eficiencia !== null && t.eficiencia < LIMITE_ATENCAO && (
            <Alerta tipo="erro">Eficiência do período em {fmtPct(t.eficiencia)}, abaixo de 95%. Verificar retornos.</Alerta>
          )}
          {vermelhas.length > 0 && (
            <Alerta tipo="erro">
              {vermelhas.length} operação(ões) em VERMELHO: {vermelhas.map((e) => `${e.rota} (${fmtPct(e.eficiencia)})`).join(', ')}.
            </Alerta>
          )}
          {nAmarelo > 0 && <Alerta tipo="aviso">{nAmarelo} operação(ões) em AMARELO, entre 95% e 97,99%.</Alerta>}
          {fd.length > 0 && <Alerta tipo="aviso">{fd.length} ocorrência(s) de devolução/reentrega no período.</Alerta>}
          {divergeBases && (
            <Alerta tipo="info">
              Conferência entre bases: a base de devoluções tem {dev.cancelamentos} cancelamento(s) e {dev.reentregas} reentrega(s); as colunas da
              BASE_DIARIA somam {t.cancelamento} e {t.reentrega}. O painel segue a base de devoluções, como o Excel.
            </Alerta>
          )}
          {t.eficiencia !== null && t.eficiencia >= META_EFICIENCIA && (
            <Alerta tipo="ok">Eficiência de {fmtPct(t.eficiencia)}: meta JAE de 98% atingida.</Alerta>
          )}
          {!fe.length && <Alerta tipo="info">Nenhuma operação no filtro atual.</Alerta>}
        </Painel>
      </div>
    </>
  );
}

// ===================================================================== POR DIA
export function AbaPorDia({ fe }: { fe: Entrega[] }) {
  const dias = porGrupo(fe, (e) => e.data).sort((a, b) => a.chave.localeCompare(b.chave));
  return (
    <>
      <Painel titulo="Evolução diária" sub="Pedidos × Realizadas">
        <GraficoPedidosRealizadas rotulos={dias.map((d) => fmtData(d.chave))} pedidos={dias.map((d) => d.pedidos)} realizadas={dias.map((d) => d.realizadas)} />
      </Painel>
      <Painel titulo="Resumo por dia" sub={`${dias.length} dia(s)`}>
        <Tabela
          linhas={dias}
          ordemInicial={{ coluna: 0, desc: true }}
          colunas={[
            { rotulo: 'Data', valor: (d) => d.chave, render: (d) => fmtData(d.chave) },
            { rotulo: 'Rotas', valor: (d) => new Set(fe.filter((e) => e.data === d.chave).map((e) => e.rota)).size, num: true },
            { rotulo: 'Pedidos', valor: (d) => d.pedidos, num: true },
            { rotulo: 'Realizadas', valor: (d) => d.realizadas, num: true },
            { rotulo: 'Retornos', valor: (d) => d.retornos, num: true },
            { rotulo: 'Eficiência', valor: (d) => d.eficiencia, render: (d) => fmtPct(d.eficiencia), num: true },
            { rotulo: 'Semáforo', valor: (d) => d.semaforo, render: (d) => <Sinal semaforo={d.semaforo} /> },
            { rotulo: 'Verde', valor: (d) => d.verde, num: true },
            { rotulo: 'Amarelo', valor: (d) => d.amarelo, num: true },
            { rotulo: 'Vermelho', valor: (d) => d.vermelho, num: true },
          ]}
        />
      </Painel>
    </>
  );
}

// ===================================================================== ROTAS
export function AbaRotas({ fe }: { fe: Entrega[] }) {
  const rotas = useMemo(() => porGrupo(fe, (e) => e.rota), [fe]);
  const porVolume = [...rotas].sort((a, b) => b.pedidos - a.pedidos);
  const porEf = [...rotas].filter((r) => r.eficiencia !== null).sort((a, b) => a.eficiencia! - b.eficiencia!);
  const comRetorno = rotas.filter((r) => r.retornos > 0);
  const abaixo = rotas.filter((r) => r.eficiencia !== null && r.eficiencia < LIMITE_ATENCAO);
  const ped = rotas.reduce((s, r) => s + r.pedidos, 0);

  return (
    <>
      <Kpis>
        <Kpi rotulo="Rotas distintas" valor={rotas.length} contexto={`${fe.length} operações`} />
        <Kpi rotulo="Maior volume" valor={porVolume[0]?.chave ?? '—'} menor contexto={porVolume[0] ? `${porVolume[0].pedidos} pedidos` : ''} />
        <Kpi rotulo="Com retorno" valor={comRetorno.length} contexto={`${comRetorno.reduce((s, r) => s + r.retornos, 0)} retornos`} />
        <Kpi rotulo="Abaixo de 95%" valor={abaixo.length} semaforo={abaixo.length ? 'VERMELHO' : 'VERDE'} contexto={abaixo.map((r) => r.chave).join(', ') || 'Nenhuma'} />
        <Kpi rotulo="Média pedidos/rota" valor={rotas.length ? (ped / rotas.length).toFixed(1).replace('.', ',') : '—'} />
      </Kpis>
      <div className={s.g2}>
        <Painel titulo="Volume: top 15 rotas" sub="Pedidos">
          <Barras dados={porVolume.slice(0, 15).map((r) => [r.chave, r.pedidos])} />
        </Painel>
        <Painel titulo="Eficiência por rota" sub="Das menores para as maiores · cor = semáforo">
          <Barras dados={porEf.slice(0, 15).map((r) => [r.chave, r.eficiencia! * 100])} formatar={pctBarra} cor={corEf} max={100} />
        </Painel>
      </div>
      <Painel titulo="Todas as rotas" sub={`${rotas.length} rota(s)`}>
        <Tabela linhas={rotas} colunas={colGrupo('Rota')} ordemInicial={{ coluna: 3, desc: true }} />
      </Painel>
    </>
  );
}

// ===================================================================== EQUIPE
export function AbaEquipe({ fe }: { fe: Entrega[] }) {
  // Cada operação conta para o ajudante 1 e, se houver, para o ajudante 2.
  const participacoes = useMemo(
    () => fe.flatMap((e) => [e.ajudante, e.ajudante2].filter(Boolean).map((nome) => ({ ...e, nome }))),
    [fe],
  );
  const ajs = useMemo(() => porGrupo(participacoes, (e) => (e as Entrega & { nome: string }).nome), [participacoes]);
  const porVolume = [...ajs].sort((a, b) => b.pedidos - a.pedidos);
  const porEf = [...ajs].filter((a) => a.eficiencia !== null).sort((a, b) => b.eficiencia! - a.eficiencia! || b.pedidos - a.pedidos);
  const abaixo = ajs.filter((a) => a.eficiencia !== null && a.eficiencia < LIMITE_ATENCAO);
  const dupla = fe.filter((e) => e.ajudante2).length;

  return (
    <>
      <Kpis>
        <Kpi rotulo="Ajudantes ativos" valor={ajs.length} contexto={`${fe.length} operações`} />
        <Kpi rotulo="Maior volume" valor={porVolume[0]?.chave ?? '—'} menor contexto={porVolume[0] ? `${porVolume[0].pedidos} pedidos` : ''} />
        <Kpi rotulo="Pedidos atendidos" valor={fmtNum(fe.reduce((s, e) => s + e.pedidos, 0))} contexto="Soma das operações" />
        <Kpi rotulo="Abaixo de 95%" valor={abaixo.length} semaforo={abaixo.length ? 'VERMELHO' : 'VERDE'} contexto={abaixo.map((a) => a.chave).join(', ') || 'Nenhum'} />
        <Kpi rotulo="Operações em dupla" valor={dupla} contexto={fe.length ? `${fmtPct(dupla / fe.length, 0)} das operações` : ''} />
      </Kpis>
      <div className={s.g2}>
        <Painel titulo="Ranking por volume" sub="Pedidos (operações em dupla contam para os dois)">
          <Barras dados={porVolume.slice(0, 15).map((a) => [a.chave, a.pedidos])} />
        </Painel>
        <Painel titulo="Ranking por eficiência" sub="Das menores para as maiores · cor = semáforo">
          <Barras dados={[...porEf].reverse().slice(0, 15).map((a) => [a.chave, a.eficiencia! * 100])} formatar={pctBarra} cor={corEf} max={100} />
        </Painel>
      </div>
      <Painel titulo="Todos os ajudantes" sub={`${ajs.length} pessoa(s)`}>
        <Tabela
          linhas={ajs}
          ordemInicial={{ coluna: 3, desc: true }}
          colunas={colGrupo('Ajudante', [{ rotulo: 'Méd. ped./op.', valor: (l) => +(l.pedidos / l.operacoes).toFixed(1), num: true }])}
        />
      </Painel>
    </>
  );
}

// ===================================================================== DEVOLUÇÕES
export function AbaDevolucoes({ fd }: { fd: Devolucao[] }) {
  const r = resumoDevolucoes(fd);
  return (
    <>
      <Kpis>
        <Kpi rotulo="Ocorrências" valor={r.total} contexto={`${r.clientes} cliente(s)`} />
        <Kpi rotulo="Reentregas" valor={r.reentregas} contexto={r.total ? `${fmtPct(r.reentregas / r.total, 0)} das ocorrências` : ''} />
        <Kpi rotulo="Cancelamentos" valor={r.cancelamentos} contexto={r.total ? `${fmtPct(r.cancelamentos / r.total, 0)} das ocorrências` : ''} />
        <Kpi rotulo="Valor em risco" valor={fmtMoeda(r.valor)} menor contexto="Soma do valor das NFs" />
        <Kpi rotulo="Destinos afetados" valor={r.rotas} contexto="Coluna ROTA da base de devoluções" />
      </Kpis>
      <div className={s.g2}>
        <Painel titulo="Motivos de devolução" sub="Ocorrências">
          <Barras dados={contar(fd, (d) => d.motivo).slice(0, 12)} />
        </Painel>
        <Painel titulo="Setor responsável" sub="Ocorrências">
          <Barras dados={contar(fd, (d) => d.setor)} cor={() => 'var(--jae-cinza)'} />
          <div style={{ marginTop: 16 }} />
          <h3 className="rotulo" style={{ marginBottom: 8 }}>Tratativa</h3>
          <Barras dados={contar(fd, (d) => d.tratativa ?? '')} cor={() => 'var(--teal-900)'} />
        </Painel>
      </div>
      <Painel titulo="Registros de devoluções" sub={`${fd.length} registro(s)`}>
        <Tabela
          linhas={fd}
          buscavel
          placeholderBusca="Buscar cliente, NF, destino, motivo..."
          ordemInicial={{ coluna: 0, desc: true }}
          colunas={[
            { rotulo: 'Data', valor: (d) => d.data, render: (d) => fmtData(d.data) },
            { rotulo: 'NF', valor: (d) => d.nf, mono: true },
            { rotulo: 'Cliente', valor: (d) => d.cliente },
            { rotulo: 'Destino', valor: (d) => d.rota },
            { rotulo: 'Motivo', valor: (d) => d.motivo },
            { rotulo: 'Setor', valor: (d) => d.setor },
            { rotulo: 'Tratativa', valor: (d) => d.tratativa },
            { rotulo: 'Valor NF', valor: (d) => d.valor, render: (d) => fmtMoeda(d.valor), num: true },
            { rotulo: 'Observação', valor: (d) => d.observacao },
          ]}
        />
      </Painel>
    </>
  );
}

// ===================================================================== REGISTROS
export function AbaRegistros({ fe, avisos }: { fe: Entrega[]; avisos: Aviso[] }) {
  return (
    <>
      <Painel titulo="Todas as operações" sub={`${fe.length} registro(s)`}>
        <Tabela
          linhas={fe}
          buscavel
          placeholderBusca="Buscar rota, ajudante, veículo, ID..."
          colunas={[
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
          ]}
        />
      </Painel>
      <Painel titulo="Qualidade do dado" sub={`${avisos.length} aviso(s) gerados na leitura da planilha`}>
        <Tabela
          linhas={avisos}
          porPagina={50}
          colunas={[
            { rotulo: 'Aba', valor: (a) => a.aba },
            { rotulo: 'Linha', valor: (a) => a.linha, num: true },
            { rotulo: 'Tipo', valor: (a) => a.tipo },
            { rotulo: 'Mensagem', valor: (a) => a.mensagem },
          ]}
        />
      </Painel>
    </>
  );
}
