'use client';

import { useEffect, useState } from 'react';
import { consolidar, eficienciaOp, eficienciaPonderada, eficienciaVales, semaforo } from '@/lib/monitoramento/regras/indicadores';
import { fmtData, fmtMoeda, fmtNum, fmtPct } from '@/lib/monitoramento/dados/agregacoes';
import type { Devolucao, Entrega, ValeDoPeriodo } from '@/lib/monitoramento/dados/tipos';
import { rotuloPessoa } from '@/lib/monitoramento/regras/normalizacao';
import { chaveRota } from '@/lib/monitoramento/regras/rotas';
import { ligarDevolucoes } from '@/lib/monitoramento/dados/ligacao';
import type { SaidaNF } from '@/lib/monitoramento/dados/reentregas';
import { Kpi, Kpis, Sinal } from './ui';
import s from './detalhe.module.css';

/**
 * Detalhe de uma ROTA, de um MOTORISTA ou de um AJUDANTE: todas as operações do período, uma abaixo da outra, cada uma num quadro
 * com equipe, números e os clientes com ocorrência. Usado no pop-up e no relatório PDF.
 *
 * Clientes vêm da base de devoluções, associados à operação pelo MESMO DIA + MESMA PLACA.
 * (Só para rota) devoluções da rota que não casam com nenhuma placa aparecem no fim, em "Outras ocorrências".
 */
export type TipoDetalhe = 'rota' | 'motorista' | 'ajudante';
export interface Detalhe {
  tipo: TipoDetalhe;
  nome: string;
}

/** Operações em que a rota/pessoa aparece (nomes de pessoa com a transportadora, como nos filtros). */
export function operacoesDe(d: Detalhe, fe: Entrega[]): Entrega[] {
  if (d.tipo === 'rota') return fe.filter((e) => e.rota === d.nome);
  if (d.tipo === 'motorista') return fe.filter((e) => rotuloPessoa(e.motorista, e.transportadoras.motorista) === d.nome);
  return fe.filter((e) => rotuloPessoa(e.ajudante, e.transportadoras.ajudante) === d.nome || rotuloPessoa(e.ajudante2, e.transportadoras.ajudante2) === d.nome);
}

export function DetalheOperacoes({ detalhe, fe, devolucoes, saidas = [], vales = [], impressao }: { detalhe: Detalhe; fe: Entrega[]; devolucoes: Devolucao[]; saidas?: SaidaNF[]; vales?: ValeDoPeriodo[]; impressao?: boolean }) {
  const ops = operacoesDe(detalhe, fe).sort((a, b) => a.data.localeCompare(b.data) || a.idCarga.localeCompare(b.idCarga));
  const { usadas, aproximadas, porOp } = ligarDevolucoes(ops, fe, devolucoes, saidas);
  const k = detalhe.tipo === 'rota' ? chaveRota(detalhe.nome) : null;
  const dias = new Set(ops.map((o) => o.data));
  const outras = k === null ? [] : devolucoes.filter((d) => !usadas.has(d) && chaveRota(d.rota) === k && (dias.size === 0 || dias.has(d.data)));

  const t = consolidar(ops);
  const todasDevs = [...porOp.flatMap((x) => x.devs), ...outras];
  const reent = todasDevs.filter((d) => d.tratativa === 'REENTREGA').length;
  const canc = todasDevs.filter((d) => d.tratativa === 'CANCELAR').length;
  const nfsRomaneio = useNfsDoRomaneio(impressao ? [] : ops.map((o) => `${o.data}|${o.idCarga}`));
  // NFs que voltaram nesta operação: marcadas na lista do romaneio (a tratativa já aparece na tabela abaixo).
  const tratDaNF = new Map(todasDevs.map((d) => [`${d.data}|${d.nf}`, d.tratativa]));

  return (
    <div className={s.detalhe} data-impressao={impressao}>
      <Kpis>
        <Kpi rotulo="Operações" valor={ops.length} contexto={`${dias.size} dia(s)`} />
        <Kpi rotulo="Pedidos" valor={fmtNum(t.pedidos)} contexto={`${fmtNum(t.realizadas)} realizados`} />
        <Kpi rotulo="Pontualidade & Entrega (pedidos)" eficiencia valor={fmtPct(t.eficiencia)} semaforo={t.semaforo} contexto={t.semaforo ? <Sinal semaforo={t.semaforo} /> : '—'} />
        {(t.vales ?? 0) > 0 && (
          <>
            <Kpi rotulo="Pontualidade & Entrega dos vales" eficiencia valor={fmtPct(t.eficienciaVales)} semaforo={semaforo(t.eficienciaVales)} contexto={`${fmtNum(t.valesRealizados ?? 0)} de ${fmtNum(t.vales ?? 0)} vales realizados`} />
            <Kpi rotulo="Ponderada (pedidos + vales)" valor={fmtPct(t.eficienciaPonderada)} contexto="só para leitura do desempenho" />
          </>
        )}
        <Kpi rotulo="Ocorrências" valor={todasDevs.length} contexto={`${reent} reentrega(s) · ${canc} cancelamento(s)`} />
        <Kpi rotulo="Valor das NFs" valor={fmtMoeda(todasDevs.reduce((a, d) => a + d.valor, 0))} menor />
      </Kpis>

      {!ops.length && <p className={s.vazio}>Nenhuma operação no período filtrado.</p>}

      {porOp.map(({ op, devs, semNfCancel, semNfReent }, i) => {
        const ef = eficienciaOp(op);
        const sem = semaforo(ef);
        return (
          <article key={`${op.data}-${op.idCarga}`} className={s.operacao}>
            <header className={s.opCab}>
              <span className={s.opNum}>{i + 1}</span>
              <strong>{fmtData(op.data)}</strong>
              {detalhe.tipo !== 'rota' && <strong>{op.rota}</strong>}
              <span className="mono">ID {op.idCarga}</span>
              <span className="mono">{op.veiculo}</span>
              <span className={s.opStatus}>{op.status}</span>
              <span className={s.opEf}>
                {fmtPct(ef)} <Sinal semaforo={sem} />
              </span>
            </header>

            <div className={s.opCorpo}>
              <dl className={s.equipe}>
                <div>
                  <dt>Motorista</dt>
                  <dd>{rotuloPessoa(op.motorista, op.transportadoras.motorista) || '—'}</dd>
                </div>
                <div>
                  <dt>Ajudante</dt>
                  <dd>{rotuloPessoa(op.ajudante, op.transportadoras.ajudante) || '—'}</dd>
                </div>
                <div>
                  <dt>Ajudante 2</dt>
                  <dd>{rotuloPessoa(op.ajudante2, op.transportadoras.ajudante2) || '—'}</dd>
                </div>
                <div>
                  <dt>Recebido por</dt>
                  <dd>{op.recebidoPor || '—'}</dd>
                </div>
              </dl>

              <table className={s.numeros}>
                <thead>
                  <tr>
                    <th>Pedidos</th>
                    <th>Realizadas</th>
                    <th>Cancel.</th>
                    <th>Reent.</th>
                    <th>Pendentes</th>
                    {(op.vales ?? 0) > 0 && <th>Vales</th>}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{op.pedidos}</td>
                    <td data-tom={op.realizadas ? 'entregue' : undefined}>{op.realizadas}</td>
                    <td data-tom={op.cancelamento ? 'cancelamento' : undefined}>{op.cancelamento}</td>
                    <td data-tom={op.reentrega ? 'reentrega' : undefined}>{op.reentrega}</td>
                    <td>{op.pendentes}</td>
                    {(op.vales ?? 0) > 0 && (
                      <td title="Vales que saíram com esta operação (não entram na pontualidade & entrega; ficam à parte)">
                        {op.vales} ({op.valesRealizados ?? 0} realiz.) · vales {fmtPct(eficienciaVales(op))} · ponderada {fmtPct(eficienciaPonderada(op))}
                      </td>
                    )}
                  </tr>
                </tbody>
              </table>
            </div>

            {(op.vales ?? 0) > 0 && (
              <p className={s.nfsRomaneio}>
                <span className="rotulo">
                  Vales nesta operação ({op.vales}, {op.valesRealizados ?? 0} realizados) · fora da pontualidade & entrega da operação
                </span>{' '}
                {vales
                  .filter((v) => v.data === op.data && v.idCarga === op.idCarga)
                  .map((v) => (
                    <span key={`${v.codigo}-${v.n}`} data-trat={v.status === 'SIM' ? undefined : 'CANCELAR'}>
                      <span className="mono">{v.codigo}</span> {v.cliente} · {v.status ?? 'sem retorno'}
                    </span>
                  ))}
              </p>
            )}
            {nfsRomaneio?.[`${op.data}|${op.idCarga}`] && (
              <p className={s.nfsRomaneio}>
                <span className="rotulo">NFs do romaneio ({nfsRomaneio[`${op.data}|${op.idCarga}`].length})</span>{' '}
                {nfsRomaneio[`${op.data}|${op.idCarga}`].map((nf) => (
                  <span key={nf} className="mono" data-trat={tratDaNF.get(`${op.data}|${nf}`)}>
                    {nf}
                  </span>
                ))}
              </p>
            )}
            <Ocorrencias
              titulo={`Clientes com ocorrência (${devs.length})`}
              devs={devs}
              aproximadas={aproximadas}
              vazio={semNfCancel + semNfReent ? undefined : 'Nenhuma devolução registrada para este veículo neste dia.'}
            />
            {semNfCancel + semNfReent > 0 && (
              <p className={s.semNf}>
                {[semNfCancel && `${semNfCancel} cancelamento(s)`, semNfReent && `${semNfReent} reentrega(s)`].filter(Boolean).join(' e ')} desta operação
                {semNfCancel + semNfReent > 1 ? ' não têm' : ' não tem'} NF na base de devoluções: motivo não informado. A planilha diária registra o retorno,
                mas a base de devoluções não tem nota deste dia para esta placa.
              </p>
            )}
          </article>
        );
      })}

      {outras.length > 0 && (
        <article className={s.operacao}>
          <header className={s.opCab}>
            <strong>Outras ocorrências registradas para a rota</strong>
            <span className={s.dica}>sem placa correspondente a uma operação do período</span>
          </header>
          <Ocorrencias titulo={`Clientes (${outras.length})`} devs={outras} comData />
        </article>
      )}
    </div>
  );
}

/** NFs do romaneio (Fusion) de cada operação, buscadas só quando o pop-up abre (item 45). */
function useNfsDoRomaneio(chaves: string[]) {
  const pedido = chaves.slice(0, 200).join(',');
  const [r, setR] = useState<Record<string, string[]> | null>(null);
  useEffect(() => {
    if (!pedido) return;
    let vivo = true;
    fetch(`/api/monitoramento/romaneios?ops=${encodeURIComponent(pedido)}`)
      .then((x) => (x.ok ? x.json() : null))
      .then((j) => vivo && setR(j))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [pedido]);
  return r;
}

function Ocorrencias({ titulo, devs, vazio, comData, aproximadas }: { titulo: string; devs: Devolucao[]; vazio?: string; comData?: boolean; aproximadas?: Set<Devolucao> }) {
  if (!devs.length) return vazio ? <p className={s.semOcorrencia}>{vazio}</p> : null;
  return (
    <div className={s.ocorrencias}>
      <h4 className="rotulo">{titulo}</h4>
      <table>
        <thead>
          <tr>
            {comData && <th>Data</th>}
            <th>NF</th>
            <th>Cliente</th>
            <th>Motivo</th>
            <th>Setor</th>
            <th>Tratativa</th>
            <th data-num>Valor</th>
            <th>Observação</th>
          </tr>
        </thead>
        <tbody>
          {devs.map((d) => (
            <tr key={`${d.data}-${d.nf}`}>
              {comData && <td>{fmtData(d.data)}</td>}
              <td className="mono">
                {d.nf}
                {aproximadas?.has(d) && (
                  <span className={s.aproximada} title="Ligada pela rota/motorista do dia: a placa na base de devoluções é diferente da planilha diária">
                    placa na base: {d.veiculo || '(vazia)'}
                  </span>
                )}
              </td>
              <td>{d.cliente}</td>
              <td>{d.motivo}</td>
              <td>{d.setor}</td>
              <td data-trat={d.tratativa}>{d.tratativa}</td>
              <td data-num>{fmtMoeda(d.valor)}</td>
              <td className={s.obs}>{d.observacao}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
