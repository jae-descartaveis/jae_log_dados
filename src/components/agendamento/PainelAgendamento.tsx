'use client';

import { BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, LineElement, PointElement, Tooltip, type ChartOptions } from 'chart.js';
import { useMemo, useState } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import p from '@/components/comum/painel.module.css';
import { calculoRecebimento, entraNosIndicadores, fmtMin, fmtNum, portoesDe } from '@/lib/agendamento/regras';
import type { Agendamento } from '@/lib/agendamento/tipos';
import { COR } from '@/lib/ui/cores';
import { SelecaoPeriodo } from '@/components/comum/SelecaoPeriodo';
import { chaveDoPeriodo, chavesPeriodo, FMT_PERIODO, fmtPeriodo, juntarPeriodo, type Visao } from '@/lib/monitoramento/dados/agregacoes';
import { useDadosAgendamento } from './DadosAgendamento';
import s from './agendamento.module.css';

ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, Tooltip, Legend);

const media = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
};
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

/** Eixos e grade discretos, sem cantos arredondados (DESIGN.md), tooltip no índice do dia. */
function opcoes(legenda: boolean, sufixo = ''): ChartOptions<'bar' | 'line'> {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: legenda, position: 'top', align: 'start', labels: { boxWidth: 10, boxHeight: 10, useBorderRadius: false, color: COR.textoSec } },
      tooltip: { cornerRadius: 0, callbacks: sufixo ? { label: (c) => `${c.dataset.label}: ${c.raw === null ? '—' : fmtMin(Number(c.raw))}` } : undefined },
    },
    scales: {
      x: { stacked: legenda, grid: { display: false }, border: { color: COR.borda }, ticks: { color: COR.textoSec } },
      y: { stacked: legenda, beginAtZero: true, grid: { color: COR.borda }, border: { display: false }, ticks: { color: COR.textoSec, precision: 0, callback: sufixo ? (v) => fmtMin(Number(v)) : undefined } },
    },
  };
}


/**
 * DASHBOARD do Agendamento (26/11/2026). Indicador principal: pedidos (notas) por dia. Conforme os
 * horários forem lançados na baixa, o tempo de operação (chegada → saída) e as etapas. Agendamentos
 * marcados "fora dos indicadores" (importados sem baixa) não entram em nada; cancelados só na contagem própria.
 */
export function PainelAgendamento() {
  const { hoje, lista } = useDadosAgendamento();
  // Período no padrão do Monitoramento (26/11/2026): visão diária, semanal ou mensal e os períodos marcados
  // (nenhum = todo o histórico). Abre no mês atual. Dias futuros já agendados entram se estiverem no período.
  const [visao, setVisao] = useState<Visao>('mes');
  const [periodo, setPeriodo] = useState(() => chaveDoPeriodo('mes', hoje));
  const marcados = useMemo(() => new Set(chavesPeriodo(periodo)), [periodo]);
  const noPeriodo = (data: string) => !marcados.size || marcados.has(chaveDoPeriodo(visao, data));
  // Opções: todos os períodos que têm agendamento (inclusive futuros), do mais recente para o mais antigo.
  const opcoesPeriodo = useMemo(
    () => [...new Set(lista.filter(entraNosIndicadores).map((a) => chaveDoPeriodo(visao, a.dataAgenda)))].sort().reverse(),
    [lista, visao],
  );
  const trocarVisao = (v: Visao) => {
    setVisao(v);
    setPeriodo(chaveDoPeriodo(v, hoje));
  };

  const d = useMemo(() => {
    const doPeriodo = lista.filter((a) => noPeriodo(a.dataAgenda) && entraNosIndicadores(a));
    const validos = doPeriodo.filter((a) => a.estado !== 'cancelado');
    const notas = (l: Agendamento[]) => l.reduce((n, a) => n + a.notas.length, 0);
    const passados = validos.filter((a) => a.dataAgenda < hoje);

    const dias = [...new Set(validos.map((a) => a.dataAgenda))].sort();
    const porDia = dias.map((dia) => {
      const l = validos.filter((a) => a.dataAgenda === dia);
      const calc = l.map((a) => (a.recebimento ? calculoRecebimento(a.recebimento, a.previsaoMin) : null));
      return {
        dia,
        entregues: notas(l.filter((a) => a.estado === 'recebido')),
        naoEntregues: notas(l.filter((a) => a.estado === 'nao_entregue')),
        agendados: notas(l.filter((a) => a.estado === 'agendado')),
        operacao: media(calc.map((c) => c?.total ?? null)),
      };
    });

    const calcs = validos.flatMap((a) => (a.recebimento ? [{ a, c: calculoRecebimento(a.recebimento, a.previsaoMin) }] : []));
    const tempos = {
      espera: media(calcs.map((x) => x.c.espera)),
      descarga: media(calcs.map((x) => x.c.descarga)),
      contagem: media(calcs.map((x) => x.c.contagem)),
      operacao: media(calcs.map((x) => x.c.total)),
      comOperacao: calcs.filter((x) => x.c.total !== null).length,
      acimaPrevisao: calcs.filter((x) => x.c.diferencaPrevisao !== null && x.c.diferencaPrevisao > 0).length,
      comPrevisao: calcs.filter((x) => x.c.diferencaPrevisao !== null).length,
    };

    const portoes = new Map<string, number>();
    for (const a of validos) for (const pt of portoesDe(a.local)) portoes.set(pt, (portoes.get(pt) ?? 0) + a.notas.length);

    const forn = new Map<string, Agendamento[]>();
    for (const a of validos) forn.set(a.fornecedor, [...(forn.get(a.fornecedor) ?? []), a]);
    const fornecedores = [...forn.entries()]
      .map(([nome, l]) => ({
        nome,
        notas: notas(l),
        entregues: notas(l.filter((a) => a.estado === 'recebido')),
        naoEntregues: notas(l.filter((a) => a.estado === 'nao_entregue')),
        descarga: media(l.map((a) => (a.recebimento ? calculoRecebimento(a.recebimento, a.previsaoMin).descarga : null))),
      }))
      .sort((x, y) => y.notas - x.notas || x.nome.localeCompare(y.nome, 'pt-BR'))
      .slice(0, 12);

    return {
      notas: notas(validos),
      agendamentos: validos.length,
      dias: dias.length,
      notasPassadas: notas(passados),
      entregues: notas(passados.filter((a) => a.estado === 'recebido')),
      naoEntregues: notas(validos.filter((a) => a.estado === 'nao_entregue')),
      cancelados: notas(doPeriodo.filter((a) => a.estado === 'cancelado')),
      reagendados: validos.filter((a) => a.reagendamentos.length > 0).length,
      porDia,
      tempos,
      portoes: [...portoes.entries()].sort((x, y) => x[0].localeCompare(y[0], 'pt-BR', { numeric: true })),
      fornecedores,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista, visao, marcados, hoje]);

  return (
    <main className={s.pagina}>
      <div className={s.cabecalho}>
        <div>
          <h1 className={s.titulo}>Dashboard</h1>
          <p className={s.sub}>
            Agendamentos e recebimentos · {fmtPeriodo(visao, periodo)}. Pedidos = notas agendadas (cada nota é uma linha); dias futuros já agendados entram no período.
          </p>
        </div>
      </div>

      <section className={s.filtros} aria-label="Período">
        <label>
          <span className="rotulo">Visão</span>
          <span className={p.segmentado} style={{ marginTop: 0 }} role="group">
            {(['dia', 'semana', 'mes'] as Visao[]).map((v) => (
              <button key={v} aria-pressed={visao === v} onClick={() => trocarVisao(v)}>
                {{ dia: 'Diária', semana: 'Semanal', mes: 'Mensal' }[v]}
              </button>
            ))}
          </span>
        </label>
        <SelecaoPeriodo
          rotulo={{ dia: 'Dias', semana: 'Semanas', mes: 'Meses' }[visao]}
          tipo={visao}
          valor={chavesPeriodo(periodo)}
          aplicar={(l) => setPeriodo(juntarPeriodo(l))}
          opcoes={opcoesPeriodo}
          formatar={FMT_PERIODO[visao]}
          resumo={fmtPeriodo(visao, periodo)}
          todos="Todo o histórico"
        />
      </section>

      <section className={s.kpis} aria-label="Indicadores do período">
        <div className={s.kpi}>
          <span className="rotulo">Notas agendadas</span>
          <div className={s.kpiValor}>{fmtNum(d.notas)}</div>
          <div className={s.kpiCtx}>em {fmtNum(d.agendamentos)} agendamento(s)</div>
        </div>
        <div className={s.kpi}>
          <span className="rotulo">Notas por dia</span>
          <div className={s.kpiValor}>{d.dias ? fmtNum(d.notas / d.dias, 1) : '—'}</div>
          <div className={s.kpiCtx}>média em {d.dias} dia(s) com agendamento</div>
        </div>
        <div className={s.kpi} data-tom="verde">
          <span className="rotulo">Entregues</span>
          <div className={s.kpiValor}>{pct(d.entregues, d.notasPassadas)}</div>
          <div className={s.kpiCtx}>
            {fmtNum(d.entregues)} de {fmtNum(d.notasPassadas)} notas de dias já passados
          </div>
        </div>
        <div className={s.kpi} data-tom="vermelho">
          <span className="rotulo">Não entregues</span>
          <div className={s.kpiValor}>{fmtNum(d.naoEntregues)}</div>
          <div className={s.kpiCtx}>
            notas · {fmtNum(d.cancelados)} cancelada(s) · {fmtNum(d.reagendados)} agendamento(s) reagendado(s)
          </div>
        </div>
        <div className={s.kpi}>
          <span className="rotulo">Tempo de operação</span>
          <div className={s.kpiValor}>{d.tempos.operacao !== null ? fmtMin(d.tempos.operacao) : '—'}</div>
          <div className={s.kpiCtx}>média chegada → saída · {fmtNum(d.tempos.comOperacao)} baixa(s)</div>
        </div>
        <div className={s.kpi}>
          <span className="rotulo">Tempo de descarga</span>
          <div className={s.kpiValor}>{d.tempos.descarga !== null ? fmtMin(d.tempos.descarga) : '—'}</div>
          <div className={s.kpiCtx}>
            {d.tempos.comPrevisao ? `${pct(d.tempos.acimaPrevisao, d.tempos.comPrevisao)} acima da previsão` : 'entrada para descarga → saída'}
          </div>
        </div>
      </section>

      <section className={s.painelGrafico}>
        <h2 className="rotulo">Pedidos por dia (notas agendadas)</h2>
        {d.porDia.length ? (
          <div className={s.grafico}>
            <Bar
              options={opcoes(true) as ChartOptions<'bar'>}
              data={{
                labels: d.porDia.map((x) => ddmm(x.dia)),
                datasets: [
                  { label: 'Entregues', data: d.porDia.map((x) => x.entregues), backgroundColor: COR.teal700, borderRadius: 0, maxBarThickness: 32 },
                  { label: 'Não entregues', data: d.porDia.map((x) => x.naoEntregues), backgroundColor: COR.vermelho, borderRadius: 0, maxBarThickness: 32 },
                  { label: 'Agendados', data: d.porDia.map((x) => x.agendados), backgroundColor: COR.cinza, borderRadius: 0, maxBarThickness: 32 },
                ],
              }}
            />
          </div>
        ) : (
          <div className={s.vazio}>Nenhum agendamento no período.</div>
        )}
      </section>

      <div className={s.duasColunas}>
        <section className={s.painelGrafico}>
          <h2 className="rotulo">Tempo de operação por dia (média chegada → saída)</h2>
          {d.porDia.some((x) => x.operacao !== null) ? (
            <div className={s.grafico}>
              <Line
                options={opcoes(false, 'min') as ChartOptions<'line'>}
                data={{
                  labels: d.porDia.map((x) => ddmm(x.dia)),
                  datasets: [{ label: 'Tempo de operação', data: d.porDia.map((x) => x.operacao), borderColor: COR.teal700, backgroundColor: COR.teal700, borderWidth: 2, pointRadius: 3, spanGaps: true }],
                }}
              />
            </div>
          ) : (
            <div className={s.vazio}>Ainda sem horários de chegada e saída lançados no período. Eles entram pela tela Recebimento.</div>
          )}
        </section>

        <section className={s.painelGrafico}>
          <h2 className="rotulo">Tempos médios por etapa</h2>
          <table className={s.notas}>
            <thead>
              <tr>
                <th>Etapa</th>
                <th>Do horário ao horário</th>
                <th data-num>Média</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Espera no pátio</td>
                <td>chegada → entrada para descarga</td>
                <td data-num>{d.tempos.espera !== null ? fmtMin(d.tempos.espera) : '—'}</td>
              </tr>
              <tr>
                <td>Descarga</td>
                <td>entrada para descarga → saída</td>
                <td data-num>{d.tempos.descarga !== null ? fmtMin(d.tempos.descarga) : '—'}</td>
              </tr>
              <tr>
                <td>Contagem</td>
                <td>início → fim da contagem (WMS)</td>
                <td data-num>{d.tempos.contagem !== null ? fmtMin(d.tempos.contagem) : '—'}</td>
              </tr>
              <tr>
                <td>
                  <strong>Operação</strong>
                </td>
                <td>chegada → saída</td>
                <td data-num>
                  <strong>{d.tempos.operacao !== null ? fmtMin(d.tempos.operacao) : '—'}</strong>
                </td>
              </tr>
            </tbody>
          </table>
          <p className={p.dica} style={{ marginTop: 8 }}>
            Médias das baixas que têm os dois horários de cada etapa. Recebimentos do sistema antigo não tinham contagem.
          </p>
        </section>
      </div>

      <div className={s.duasColunas}>
        <section className={s.painelGrafico}>
          <h2 className="rotulo">Notas por portão</h2>
          {d.portoes.length ? (
            <div className={s.grafico}>
              <Bar
                options={opcoes(false) as ChartOptions<'bar'>}
                data={{
                  labels: d.portoes.map(([pt]) => (/^\d+$/.test(pt) ? `Portão ${pt}` : pt)),
                  datasets: [{ label: 'Notas', data: d.portoes.map(([, n]) => n), backgroundColor: COR.teal700, borderRadius: 0, maxBarThickness: 48 }],
                }}
              />
            </div>
          ) : (
            <div className={s.vazio}>Nenhum agendamento no período.</div>
          )}
          <p className={p.dica} style={{ marginTop: 8 }}>
            Local com dois portões (ex.: 85/89) conta nos dois.
          </p>
        </section>

        <section className={s.painelGrafico}>
          <h2 className="rotulo">Fornecedores com mais notas</h2>
          <div style={{ overflowX: 'auto' }}>
            <table className={s.notas}>
              <thead>
                <tr>
                  <th>Fornecedor</th>
                  <th data-num>Notas</th>
                  <th data-num>Entregues</th>
                  <th data-num>Não entr.</th>
                  <th data-num>Descarga</th>
                </tr>
              </thead>
              <tbody>
                {d.fornecedores.map((f) => (
                  <tr key={f.nome}>
                    <td className={s.fornecedor} title={f.nome}>
                      {f.nome}
                    </td>
                    <td data-num>{fmtNum(f.notas)}</td>
                    <td data-num>{fmtNum(f.entregues)}</td>
                    <td data-num>{f.naoEntregues ? fmtNum(f.naoEntregues) : '—'}</td>
                    <td data-num>{f.descarga !== null ? fmtMin(f.descarga) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
