'use client';

import { BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, LineElement, PointElement, Tooltip, type ChartOptions } from 'chart.js';
import { useEffect, useMemo, useState } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import p from '@/components/comum/painel.module.css';
import { calculoRecebimento, entraNosIndicadores, ETAPAS_TEMPO, FAIXAS_VOLUME, fmtMin, fmtNum, portoesDe, temposPorNF, type TempoNF } from '@/lib/agendamento/regras';
import type { Agendamento } from '@/lib/agendamento/tipos';
import { COR, SERIES } from '@/lib/ui/cores';
import { SelecaoPeriodo } from '@/components/comum/SelecaoPeriodo';
import { chaveDoPeriodo, chavesPeriodo, FMT_PERIODO, fmtPeriodo, intervaloDoPeriodo, juntarPeriodo, type Visao } from '@/lib/monitoramento/dados/agregacoes';
import { buscarAgendamentos, resumoAgendamentos, useDadosAgendamento } from './DadosAgendamento';
import s from './agendamento.module.css';

ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, Tooltip, Legend);

const media = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
};
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

/** Eixos e grade discretos, sem cantos arredondados (DESIGN.md), tooltip no índice do dia. */
function opcoes(legenda: boolean, sufixo = '', empilhar = legenda): ChartOptions<'bar' | 'line'> {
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
      x: { stacked: empilhar, grid: { display: false }, border: { color: COR.borda }, ticks: { color: COR.textoSec } },
      y: { stacked: empilhar, beginAtZero: true, grid: { color: COR.borda }, border: { display: false }, ticks: { color: COR.textoSec, precision: 0, callback: sufixo ? (v) => fmtMin(Number(v)) : undefined } },
    },
  };
}


/**
 * DASHBOARD do Agendamento (26/11/2026). Indicador principal: pedidos (notas) por dia. Conforme os
 * horários forem lançados na baixa, o tempo de operação (chegada → saída) e as etapas. Agendamentos
 * marcados "fora dos indicadores" (importados sem baixa) não entram em nada; cancelados só na contagem própria.
 */
export function PainelAgendamento() {
  const { hoje } = useDadosAgendamento();
  // Período no padrão do Monitoramento (26/11/2026): visão diária, semanal ou mensal e os períodos marcados
  // (nenhum = todo o histórico). Abre no mês atual. Dias futuros já agendados entram se estiverem no período.
  const [visao, setVisao] = useState<Visao>('mes');
  const [periodo, setPeriodo] = useState(() => chaveDoPeriodo('mes', hoje));
  const marcados = useMemo(() => new Set(chavesPeriodo(periodo)), [periodo]);
  const noPeriodo = (data: string) => !marcados.size || marcados.has(chaveDoPeriodo(visao, data));
  // Opções: todos os períodos que têm agendamento (inclusive futuros), do mais recente para o mais antigo.
  // Dados próprios, lidos do banco só para o período escolhido (02/12/2026; antes usava a base inteira das telas).
  // As opções vêm dos dias com agendamento, sem carregar os agendamentos.
  const [dias, setDias] = useState<string[] | null>(null);
  const [primeira, setPrimeira] = useState<string | null>(null);
  const [lista, setLista] = useState<Agendamento[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  useEffect(() => {
    resumoAgendamentos()
      .then((r) => {
        setDias(r.dias);
        setPrimeira(r.primeira);
      })
      .catch((e) => setErro(e instanceof Error ? e.message : 'Erro ao ler os períodos.'));
  }, []);
  useEffect(() => {
    if (dias === null) return;
    // Nenhum período marcado = todo o histórico (do primeiro agendamento ao último, futuro incluído).
    const intervalo = intervaloDoPeriodo(visao, periodo) ?? (primeira ? { de: primeira, ate: dias[dias.length - 1] ?? hoje } : null);
    if (!intervalo) {
      setLista([]);
      setCarregando(false);
      return;
    }
    let vivo = true;
    setCarregando(true);
    setErro('');
    buscarAgendamentos(intervalo.de, intervalo.ate)
      .then((l) => vivo && setLista(l))
      .catch((e) => vivo && setErro(e instanceof Error ? e.message : 'Erro ao ler os agendamentos.'))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, [visao, periodo, dias, primeira, hoje]);
  const opcoesPeriodo = useMemo(() => [...new Set((dias ?? []).map((d) => chaveDoPeriodo(visao, d)))].sort().reverse(), [dias, visao]);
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
      const t = temposPorNF(l);
      return {
        dia,
        entregues: notas(l.filter((a) => a.estado === 'recebido')),
        naoEntregues: notas(l.filter((a) => a.estado === 'nao_entregue')),
        agendados: notas(l.filter((a) => a.estado === 'agendado')),
        operacao: media(t.map((x) => x.calc.total)),
        // Média de cada etapa no dia, para o gráfico empilhado (onde o tempo do dia foi gasto).
        etapas: Object.fromEntries(ETAPAS_TEMPO.map((e) => [e.campo, media(t.map((x) => x.calc[e.campo]))])) as Record<(typeof ETAPAS_TEMPO)[number]['campo'], number | null>,
      };
    });

    // Espera no pátio pela hora de chegada (por carro): mostra se a fila se forma quando vários chegam juntos.
    const horas = new Map<number, { carros: number; esperas: (number | null)[] }>();
    for (const a of validos) {
      const r = a.recebimento;
      if (!r?.horaChegada) continue;
      const h = Number(r.horaChegada.slice(0, 2));
      if (!Number.isFinite(h)) continue;
      const o = horas.get(h) ?? { carros: 0, esperas: [] };
      o.carros++;
      o.esperas.push(calculoRecebimento(r, a.previsaoMin).espera);
      horas.set(h, o);
    }
    const esperaPorHora = [...horas.entries()].sort((x, y) => x[0] - y[0]).map(([h, o]) => ({ hora: h, carros: o.carros, espera: media(o.esperas) }));

    // Previsto × realizado (26/11/2026). Realizado = Tempo em Recebimento (entrada para descarga → saída),
    // que é do carro; previsto = previsão do agendamento (soma das notas). Quase todo agendamento tem uma nota
    // só; com mais de uma, as notas aparecem juntas ("NF 1 +1"), porque o tempo real não se divide por nota.
    const comparaveis = validos
      .filter((a) => a.recebimento)
      .map((a) => {
        const calc = calculoRecebimento(a.recebimento!, a.previsaoMin);
        const nf = a.notas[0]?.nfNumero ?? 's/ NF';
        return {
          a,
          rotulo: `${nf}${a.notas.length > 1 ? ` +${a.notas.length - 1}` : ''}`,
          previsto: a.previsaoMin ?? null,
          real: calc.descarga,
          ordem: `${a.dataAgenda} ${a.recebimento!.horaEntradaDescarga || a.recebimento!.horaChegada || '99:99'}`,
        };
      })
      .filter((x) => x.previsto !== null || x.real !== null)
      .sort((x, y) => x.ordem.localeCompare(y.ordem));
    // Semanal e mensal: por portão, a soma do dia (previsto × realizado) só dos carros com os dois tempos,
    // para comparar o mesmo conjunto. Local com dois portões (85/89) conta nos dois.
    const porPortaoDia = new Map<string, Map<string, { previsto: number; real: number; carros: number }>>();
    for (const x of comparaveis) {
      if (x.previsto === null || x.real === null) continue;
      for (const pt of portoesDe(x.a.local)) {
        const m = porPortaoDia.get(pt) ?? new Map();
        const o = m.get(x.a.dataAgenda) ?? { previsto: 0, real: 0, carros: 0 };
        o.previsto += x.previsto;
        o.real += x.real;
        o.carros++;
        m.set(x.a.dataAgenda, o);
        porPortaoDia.set(pt, m);
      }
    }
    const previstoPortao = [...porPortaoDia.entries()]
      .sort((x, y) => x[0].localeCompare(y[0], 'pt-BR', { numeric: true }))
      .map(([portao, m]) => ({ portao, dias: [...m.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([dia, o]) => ({ dia, ...o })) }));

    // Tempos POR NF (26/11/2026): cada NF conta uma vez; chegada, entrada e saída são do carro, a contagem é da NF.
    const nfs = temposPorNF(validos);
    const tempos = {
      descarga: media(nfs.map((x) => x.calc.descarga)),
      operacao: media(nfs.map((x) => x.calc.total)),
      comOperacao: nfs.filter((x) => x.calc.total !== null).length,
      acimaPrevisao: nfs.filter((x) => x.calc.diferencaPrevisao !== null && x.calc.diferencaPrevisao > 0).length,
      comPrevisao: nfs.filter((x) => x.calc.diferencaPrevisao !== null).length,
    };
    // Cada etapa: média, quantas NFs têm os dois horários e o peso da etapa no tempo de operação.
    const etapas = ETAPAS_TEMPO.map((e) => {
      const v = nfs.map((x) => x.calc[e.campo]);
      return { ...e, media: media(v), nfs: v.filter((x) => x !== null).length, maior: Math.max(0, ...v.filter((x): x is number => x !== null)) };
    });
    // Gargalo: a etapa com a maior média. Peso = média da etapa ÷ soma das médias das etapas.
    const somaEtapas = etapas.reduce((t, e) => t + (e.media ?? 0), 0);
    const gargalo = somaEtapas ? etapas.reduce((m, e) => ((e.media ?? 0) > (m.media ?? 0) ? e : m)).campo : null;
    // Tempo por volume: faixas pelos volumes da NF; contagem em minutos por 100 volumes (soma dos tempos ÷ soma dos volumes).
    const porMinuto = (l: TempoNF[], campo: 'contagem' | 'descarga') => {
      const c = l.filter((x) => x.calc[campo] !== null && x.volumes > 0);
      const vol = c.reduce((s, x) => s + x.volumes, 0);
      return vol ? (c.reduce((s, x) => s + (x.calc[campo] ?? 0), 0) / vol) * 100 : null;
    };
    let de = 0;
    const faixas = FAIXAS_VOLUME.map((f) => {
      const l = nfs.filter((x) => x.volumes > de && x.volumes <= f.ate);
      de = f.ate;
      return {
        rotulo: f.rotulo,
        nfs: l.length,
        volumesMedios: l.length ? Math.round(l.reduce((s, x) => s + x.volumes, 0) / l.length) : null,
        contagem: media(l.map((x) => x.calc.contagem)),
        descarga: media(l.map((x) => x.calc.descarga)),
        operacao: media(l.map((x) => x.calc.total)),
        contagemPor100: porMinuto(l, 'contagem'),
      };
    });
    const geralPor100 = { contagem: porMinuto(nfs, 'contagem'), descarga: porMinuto(nfs, 'descarga') };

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
        descarga: media(temposPorNF(l).map((t) => t.calc.descarga)),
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
      etapas,
      somaEtapas,
      gargalo,
      esperaPorHora,
      comparaveis,
      previstoPortao,
      faixas,
      geralPor100,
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
        {(carregando || erro) && (
          <span className={s.statusWms} data-erro={erro ? '' : undefined} style={{ alignSelf: 'flex-end' }}>
            {erro || 'Carregando o período do banco…'}
          </span>
        )}
      </section>

      <section className={s.kpis} style={{ '--n': 4 } as React.CSSProperties} aria-label="Indicadores do período">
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
      </section>

      {/* Segunda linha (26/11/2026): tudo sobre o tempo da operação, para achar o gargalo e receber mais cargas por dia. */}
      <section className={s.bloco} aria-label="Tempo da operação">
        <h2 className="rotulo">Tempo da operação · onde está o gargalo</h2>
        <div className={s.kpis} style={{ '--n': 6 } as React.CSSProperties}>
          <div className={s.kpi}>
            <span className="rotulo">Operação Total</span>
            <div className={s.kpiValor}>{d.tempos.operacao !== null ? fmtMin(d.tempos.operacao) : '—'}</div>
            <div className={s.kpiCtx}>média chegada → saída · {fmtNum(d.tempos.comOperacao)} NF(s)</div>
          </div>
          {d.etapas.map((e) => (
            <div key={e.campo} className={s.kpi} data-tom={d.gargalo === e.campo ? 'vermelho' : undefined}>
              <span className="rotulo">{e.rotulo}</span>
              <div className={s.kpiValor}>{e.media !== null ? fmtMin(e.media) : '—'}</div>
              <div className={s.kpiCtx}>
                {d.gargalo === e.campo ? 'Maior etapa · ' : ''}
                {e.media !== null && d.somaEtapas ? `${pct(e.media, d.somaEtapas)} do tempo · ` : ''}
                {fmtNum(e.nfs)} NF(s)
              </div>
            </div>
          ))}
          <div className={s.kpi}>
            <span className="rotulo">Tempo em Recebimento</span>
            <div className={s.kpiValor}>{d.tempos.descarga !== null ? fmtMin(d.tempos.descarga) : '—'}</div>
            <div className={s.kpiCtx}>
              entrada → saída{d.tempos.comPrevisao ? ` · ${pct(d.tempos.acimaPrevisao, d.tempos.comPrevisao)} acima da previsão` : ''}
            </div>
          </div>
        </div>
      </section>

      {/* Previsto × realizado (26/11/2026): na visão diária, por nota; na semanal e mensal, por portão e dia. */}
      {visao === 'dia' ? (
        <section className={s.painelGrafico}>
          <h2 className="rotulo">Tempo previsto × Tempo em Recebimento, por nota</h2>
          {d.comparaveis.length ? (
            <div className={s.grafico} style={{ height: 300 }}>
              <Bar
                options={
                  {
                    ...opcoes(true, 'min', false),
                    plugins: {
                      ...opcoes(true, 'min', false).plugins,
                      tooltip: {
                        cornerRadius: 0,
                        callbacks: {
                          title: (c) => {
                            const x = d.comparaveis[c[0].dataIndex];
                            return `NF ${x.rotulo} · ${x.a.fornecedor} · ${ddmm(x.a.dataAgenda)}`;
                          },
                          label: (c) => `${c.dataset.label}: ${c.raw === null ? 'sem dado' : fmtMin(Number(c.raw))}`,
                          footer: (c) => {
                            const x = d.comparaveis[c[0].dataIndex];
                            return x.previsto !== null && x.real !== null ? `Diferença: ${x.real >= x.previsto ? '+' : '−'}${fmtMin(Math.abs(x.real - x.previsto))}` : '';
                          },
                        },
                      },
                    },
                  } as ChartOptions<'bar'>
                }
                data={{
                  labels: d.comparaveis.map((x) => x.rotulo),
                  datasets: [
                    { label: 'Previsto', data: d.comparaveis.map((x) => x.previsto), backgroundColor: COR.cinza, borderRadius: 0, maxBarThickness: 18 },
                    { label: 'Tempo em Recebimento', data: d.comparaveis.map((x) => x.real), backgroundColor: COR.teal700, borderRadius: 0, maxBarThickness: 18 },
                  ],
                }}
              />
            </div>
          ) : (
            <div className={s.vazio}>Nenhum recebimento com previsão ou horários no período.</div>
          )}
          <p className={p.dica}>
            Uma dupla de barras por nota, na ordem de entrada. Previsto = previsão do agendamento; realizado = entrada para descarga → saída. Com mais de uma nota no carro, elas aparecem
            juntas (ex.: 217414 +1), porque o tempo real é do carro.
          </p>
        </section>
      ) : (
        <section className={s.painelGrafico}>
          <h2 className="rotulo">Tempo previsto × Tempo em Recebimento, por portão e dia</h2>
          {d.previstoPortao.length ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 12 }}>
              {d.previstoPortao.map((g) => (
                <div key={g.portao}>
                  <span className="rotulo">{/^\d+$/.test(g.portao) ? `Portão ${g.portao}` : g.portao}</span>
                  <div className={s.grafico} style={{ height: 220 }}>
                    <Bar
                      options={
                        {
                          ...opcoes(true, 'min', false),
                          plugins: {
                            ...opcoes(true, 'min', false).plugins,
                            tooltip: {
                              cornerRadius: 0,
                              callbacks: {
                                label: (c) => `${c.dataset.label}: ${fmtMin(Number(c.raw))}`,
                                footer: (c) => `${g.dias[c[0].dataIndex].carros} carro(s) com os dois tempos`,
                              },
                            },
                          },
                        } as ChartOptions<'bar'>
                      }
                      data={{
                        labels: g.dias.map((x) => ddmm(x.dia)),
                        datasets: [
                          { label: 'Previsto', data: g.dias.map((x) => x.previsto), backgroundColor: COR.cinza, borderRadius: 0, maxBarThickness: 18 },
                          { label: 'Tempo em Recebimento', data: g.dias.map((x) => x.real), backgroundColor: COR.teal700, borderRadius: 0, maxBarThickness: 18 },
                        ],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className={s.vazio}>Nenhum carro com previsão e horários de entrada e saída no período.</div>
          )}
          <p className={p.dica}>
            Soma do dia em cada portão, só dos carros com previsão e com os horários de entrada para descarga e saída (o mesmo conjunto dos dois lados). Local com dois portões (85/89)
            conta nos dois. Para ver nota a nota, mude para a visão Diária.
          </p>
        </section>
      )}

      <div className={s.duasColunas}>
        <section className={s.painelGrafico}>
          <h2 className="rotulo">Tempo por etapa por dia (média por NF)</h2>
          {d.porDia.some((x) => ETAPAS_TEMPO.some((e) => x.etapas[e.campo] !== null)) ? (
            <div className={s.grafico}>
              <Bar
                options={opcoes(true, 'min') as ChartOptions<'bar'>}
                data={{
                  labels: d.porDia.map((x) => ddmm(x.dia)),
                  datasets: ETAPAS_TEMPO.map((e, i) => ({
                    label: e.rotulo,
                    data: d.porDia.map((x) => x.etapas[e.campo]),
                    backgroundColor: SERIES[i],
                    borderRadius: 0,
                    maxBarThickness: 32,
                  })),
                }}
              />
            </div>
          ) : (
            <div className={s.vazio}>Ainda sem horários lançados no período. Eles entram pela tela Recebimento e pelo WMS.</div>
          )}
          <p className={p.dica}>Cada barra é um dia, dividida pelas etapas: a parte que mais cresce mostra onde o tempo está sendo perdido.</p>
        </section>
        <section className={s.painelGrafico}>
          <h2 className="rotulo">Tempo por etapa (média por NF)</h2>
          {/* Síntese: as etapas em sequência, cada uma com a largura da sua média. */}
          {(() => {
            const total = d.etapas.reduce((t, e) => t + (e.media ?? 0), 0);
            return total ? (
              <div className={s.linhaEtapas} role="img" aria-label={d.etapas.map((e) => `${e.rotulo}: ${e.media !== null ? fmtMin(e.media) : 'sem dado'}`).join('; ')}>
                {d.etapas.map((e, i) =>
                  e.media ? (
                    <span key={e.campo} style={{ flexGrow: e.media, background: SERIES[i], color: i >= 2 ? COR.texto : '#fff' }} title={`${e.rotulo}: ${fmtMin(e.media)}`}>
                      {e.media / total > 0.12 ? fmtMin(e.media) : ''}
                    </span>
                  ) : null,
                )}
              </div>
            ) : null;
          })()}
          <table className={s.notas}>
            <thead>
              <tr>
                <th>Etapa</th>
                <th>Do horário ao horário</th>
                <th data-num>Média</th>
                <th data-num>Maior</th>
                <th data-num>NFs</th>
              </tr>
            </thead>
            <tbody>
              {d.etapas.map((e, i) => (
                <tr key={e.campo}>
                  <td>
                    <span className={s.marcaSerie} style={{ background: SERIES[i] }} /> {e.rotulo}
                  </td>
                  <td>{e.de}</td>
                  <td data-num>{e.media !== null ? fmtMin(e.media) : '—'}</td>
                  <td data-num>{e.nfs ? fmtMin(e.maior) : '—'}</td>
                  <td data-num>{fmtNum(e.nfs)}</td>
                </tr>
              ))}
              <tr>
                <td>
                  <strong>Operação</strong>
                </td>
                <td>chegada → saída</td>
                <td data-num>
                  <strong>{d.tempos.operacao !== null ? fmtMin(d.tempos.operacao) : '—'}</strong>
                </td>
                <td data-num></td>
                <td data-num>{fmtNum(d.tempos.comOperacao)}</td>
              </tr>
            </tbody>
          </table>
          <p className={p.dica} style={{ marginTop: 8 }}>
            Cada NF conta uma vez: chegada, entrada e saída são do carro; a contagem é da própria NF (WMS). Cada etapa usa só as NFs com os dois horários. Recebimentos do sistema antigo não tinham contagem.
          </p>
        </section>
      </div>

      <div className={s.duasColunas}>
        <section className={s.painelGrafico}>
          <h2 className="rotulo">Tempo no Pátio por hora de chegada (por carro)</h2>
          {d.esperaPorHora.some((x) => x.espera !== null) ? (
            <div className={s.grafico}>
              <Bar
                options={
                  {
                    ...opcoes(false, 'min'),
                    plugins: {
                      ...opcoes(false, 'min').plugins,
                      tooltip: {
                        cornerRadius: 0,
                        callbacks: {
                          label: (c) => {
                            const x = d.esperaPorHora[c.dataIndex];
                            return `Tempo no pátio (média): ${x.espera !== null ? fmtMin(x.espera) : '—'} · ${x.carros} carro(s) chegaram`;
                          },
                        },
                      },
                    },
                  } as ChartOptions<'bar'>
                }
                data={{
                  labels: d.esperaPorHora.map((x) => `${String(x.hora).padStart(2, '0')}h`),
                  datasets: [{ label: 'Espera média', data: d.esperaPorHora.map((x) => x.espera), backgroundColor: SERIES[0], borderRadius: 0, maxBarThickness: 40 }],
                }}
              />
            </div>
          ) : (
            <div className={s.vazio}>Ainda sem horários de chegada e de entrada para descarga no período.</div>
          )}
          <p className={p.dica}>Tempo no pátio alto num horário com muitos carros indica fila: espalhar os agendamentos nesse horário reduz a espera.</p>
        </section>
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
      </div>

      {/* Tempo por volume (26/11/2026): o volume da NF pesa muito no tempo, por isso fica separado das médias gerais. */}
      <section className={s.painelGrafico}>
        <h2 className="rotulo">Tempo por volume (por NF)</h2>
        <div className={s.resumoVolume}>
          <div>
            <span className="rotulo">Contagem por 100 volumes</span>
            <strong>{d.geralPor100.contagem !== null ? fmtMin(Math.round(d.geralPor100.contagem)) : '—'}</strong>
          </div>
          <div>
            <span className="rotulo">Tempo em Recebimento por 100 volumes</span>
            <strong>{d.geralPor100.descarga !== null ? fmtMin(Math.round(d.geralPor100.descarga)) : '—'}</strong>
          </div>
          <p className={p.dica}>Soma dos tempos ÷ soma dos volumes das NFs com os dois horários, × 100. Faixas pelos volumes de cada NF.</p>
        </div>
        <div className={s.duasColunas}>
          <div className={s.grafico}>
            {d.faixas.some((f) => f.contagem !== null) ? (
              <Bar
                options={opcoes(false, 'min') as ChartOptions<'bar'>}
                data={{
                  labels: d.faixas.map((f) => `${f.rotulo} vol.`),
                  datasets: [{ label: 'Contagem média', data: d.faixas.map((f) => f.contagem), backgroundColor: COR.teal700, borderRadius: 0, maxBarThickness: 48 }],
                }}
              />
            ) : (
              <div className={s.vazio}>Ainda sem contagens do WMS no período.</div>
            )}
          </div>
          <table className={s.notas}>
            <thead>
              <tr>
                <th>Volumes da NF</th>
                <th data-num>NFs</th>
                <th data-num>Vol. médio</th>
                <th data-num>Contagem</th>
                <th data-num>Por 100 vol.</th>
                <th data-num>Em recebimento</th>
                <th data-num>Operação</th>
              </tr>
            </thead>
            <tbody>
              {d.faixas.map((f) => (
                <tr key={f.rotulo}>
                  <td>{f.rotulo}</td>
                  <td data-num>{fmtNum(f.nfs)}</td>
                  <td data-num>{f.volumesMedios !== null ? fmtNum(f.volumesMedios) : '—'}</td>
                  <td data-num>{f.contagem !== null ? fmtMin(f.contagem) : '—'}</td>
                  <td data-num>{f.contagemPor100 !== null ? fmtMin(Math.round(f.contagemPor100)) : '—'}</td>
                  <td data-num>{f.descarga !== null ? fmtMin(f.descarga) : '—'}</td>
                  <td data-num>{f.operacao !== null ? fmtMin(f.operacao) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
                  <th data-num>Em recebimento</th>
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
