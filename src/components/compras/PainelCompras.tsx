'use client';

import { BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip, type ChartOptions } from 'chart.js';
import { useMemo, useState } from 'react';
import { Bar } from 'react-chartjs-2';
import { COR_POSICAO, COR_SERIES, CURVAS, FORA_DO_TODOS, POSICOES, SEM_COMPRADOR, type Chegada, type DadosCompras, type ItemCompras, type OpcoesReferencia, type Posicao, ORDEM_EVOLUCAO } from '@/lib/compras/tipos';
import { COR } from '@/lib/ui/cores';
import { SeletorReferencia } from './SeletorReferencia';
import { TabelaCompras, fmt, type Coluna } from './TabelaCompras';
// Mesma base visual do dashboard do Monitoramento (abas, KPIs, painéis, tabelas).
import d from '@/components/monitoramento/dashboard/dashboard.module.css';
import s from './compras.module.css';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

/**
 * Compras (07/12/2026): recriação das 4 abas do artefato diário de Compras (Visão geral, Famílias, Ações de compra,
 * Excesso e encalhados), quadro a quadro, com os números calculados da coleta do SIG2000 + cadastro da planilha
 * (src/lib/compras/calculo.ts; regras em docs/compras/REGRAS.md). Tabelas com ordenação, filtros e exportação.
 */

const ABAS = ['Visão geral', 'Famílias', 'Ações de compra', 'Excesso e encalhados'] as const;
/** Faixas de dias de estoque (a 7ª barra é "Sem venda": média diária zero). */
const FAIXAS: [string, number, number][] = [
  ['≤ 7 d', -Infinity, 7],
  ['8–15 d', 7, 15],
  ['16–30 d', 15, 30],
  ['31–60 d', 30, 60],
  ['61–90 d', 60, 90],
  ['> 90 d', 90, Infinity],
];
const COR_FAIXA = [COR_POSICAO.RUPTURA, COR_POSICAO['CRÍTICO'], COR_POSICAO['ATENÇÃO'], COR_POSICAO['ESTOQUE OK'], COR_POSICAO.EXCESSO, COR_POSICAO['VENDA CASADA'], COR_POSICAO.NOVO];
const COR_CURVA = ['#17594a', '#4a6fa5', '#e3b02f'];
const SEM_PEDIDO_POS: Posicao[] = ['RUPTURA', 'CRÍTICO', 'ATENÇÃO'];
const ABREV: Record<Posicao, string> = { RUPTURA: 'Rup.', 'CRÍTICO': 'Crít.', 'ATENÇÃO': 'Aten.', 'ESTOQUE OK': 'OK', EXCESSO: 'Exc.', 'VENDA CASADA': 'V.C.', NOVO: 'Novo' };
const NOME_POS: Record<Posicao, string> = { RUPTURA: 'Ruptura', 'CRÍTICO': 'Crítico', 'ATENÇÃO': 'Atenção', 'ESTOQUE OK': 'Estoque OK', EXCESSO: 'Excesso', 'VENDA CASADA': 'Venda casada', NOVO: 'Novo' };
const ORDEM_CURVA: Record<string, number> = { A: 0, B: 1, C: 2 };

const reais = (v: number) => 'R$ ' + fmt(v);
const mi = (v: number) => (Math.abs(v) >= 1e6 ? 'R$ ' + fmt(v / 1e6, 2) + ' mi' : reais(v));
const dm = (iso: string) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const pct = (a: number, b: number) => (b ? a / b - 1 : null);
const semPedido = (i: ItemCompras) => i.pendentes <= 0;
const conta = <T,>(l: T[], f: (x: T) => boolean) => l.reduce((n, x) => n + (f(x) ? 1 : 0), 0);
const somaDias = (iso: string, n: number) => {
  const t = new Date(`${iso}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

function opcoesGrafico(
  o: { empilhado?: boolean; horizontal?: boolean; legenda?: boolean; onClick?: (i: number) => void; eixo?: (v: number) => string; dica?: (v: number) => string } = {},
): ChartOptions<'bar'> {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    indexAxis: o.horizontal ? 'y' : 'x',
    interaction: { mode: 'index', intersect: false },
    onClick: o.onClick ? (_e, el) => el[0] && o.onClick!(el[0].index) : undefined,
    onHover: o.onClick ? (e, el) => (e.native?.target as HTMLElement | null)?.style.setProperty('cursor', el.length ? 'pointer' : 'default') : undefined,
    plugins: {
      legend: { display: o.legenda ?? true, position: 'top', align: 'start', labels: { boxWidth: 10, boxHeight: 10, useBorderRadius: false } },
      tooltip: { cornerRadius: 0, callbacks: o.dica ? { label: (c) => `${c.dataset.label ? c.dataset.label + ': ' : ''}${o.dica!(Number(c.raw))}` } : undefined },
    },
    scales: {
      x: { stacked: o.empilhado, grid: { display: !!o.horizontal, color: COR.borda }, border: { color: COR.borda }, ticks: o.horizontal && o.eixo ? { callback: (v) => o.eixo!(Number(v)) } : undefined },
      y: { stacked: o.empilhado, beginAtZero: true, grid: { display: !o.horizontal, color: COR.borda }, border: { display: false }, ticks: !o.horizontal && o.eixo ? { callback: (v) => o.eixo!(Number(v)) } : undefined },
    },
  };
}

function Grafico({ altura = 260, ...p }: { altura?: number } & React.ComponentProps<typeof Bar>) {
  return (
    <div className={d.grafico} style={{ height: altura }}>
      <Bar {...p} />
    </div>
  );
}

function Painel({ titulo, sub, acao, children }: { titulo: React.ReactNode; sub?: React.ReactNode; acao?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={d.painel}>
      <div className={d.painelCab}>
        <div>
          <h2 className="rotulo">{titulo}</h2>
          {sub && <div className={d.painelSub}>{sub}</div>}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

function Kpi({ rotulo, valor, ctx, cor = '#17594a' }: { rotulo: string; valor: React.ReactNode; ctx?: React.ReactNode; cor?: string }) {
  return (
    <div className={d.kpi} style={{ borderTopColor: cor }}>
      <div className="rotulo">{rotulo}</div>
      <div className={d.kpiValor}>{valor}</div>
      {ctx && <div className={d.kpiCtx}>{ctx}</div>}
    </div>
  );
}

function Chip({ p }: { p: Posicao }) {
  return (
    <span className={s.chip}>
      <i style={{ background: COR_POSICAO[p] }} />
      {p}
    </span>
  );
}
const SemPedido = () => <span className={s.semPedido}>Sem pedido</span>;
function Variacao({ v }: { v: number | null }) {
  if (v === null) return <>–</>;
  return (
    <span className={v >= 0 ? s.positivo : s.sobe}>
      {v >= 0 ? '+' : ''}
      {fmt(v * 100, 1)}%
    </span>
  );
}

/* Colunas que se repetem nas tabelas de itens. */
const mostrarCodigo = (i: ItemCompras) => (
  <span className="mono" title={`Código Compras ${i.grupo}${i.itens.length > 1 ? ` · ${i.itens.length} itens: ${i.itens.join(', ')}` : ''}`}>
    {i.codigo}
    {i.itens.length > 1 ? ` +${i.itens.length - 1}` : ''}
  </span>
);
const cCodigo: Coluna<ItemCompras> = { rotulo: 'Cód.', valor: (i) => i.codigo, mostrar: mostrarCodigo };
const cProduto: Coluna<ItemCompras> = {
  rotulo: 'Produto',
  valor: (i) => i.descricao,
  mostrar: (i) => <span title={i.observacao ? `${i.descricao}\nObservação: ${i.observacao}` : i.descricao}>{i.descricao}</span>,
};
const cComp: Coluna<ItemCompras> = { rotulo: 'Comp.', valor: (i) => i.comprador };
const cCurva: Coluna<ItemCompras> = { rotulo: 'Curva', valor: (i) => i.curva };
const cPosicao = (comSemPedido = false): Coluna<ItemCompras> => ({
  rotulo: 'Posição',
  valor: (i) => i.posicao,
  mostrar: (i) => (
    <>
      <Chip p={i.posicao} />
      {comSemPedido && semPedido(i) && SEM_PEDIDO_POS.includes(i.posicao) && <SemPedido />}
    </>
  ),
});
const cPosicaoSP = cPosicao(true);
const cPosicaoSimples = cPosicao();
const cEstoque: Coluna<ItemCompras> = { rotulo: 'Estoque', valor: (i) => i.estoque };
const cPend: Coluna<ItemCompras> = { rotulo: 'Pend.', valor: (i) => i.pendentes };
const cDias: Coluna<ItemCompras> = { rotulo: 'Dias est.', valor: (i) => i.diasEstoque, casas: 1 };
const cDiasPend: Coluna<ItemCompras> = { rotulo: 'Dias est.+pend.', valor: (i) => i.diasComPendentes, casas: 1 };
const cComprar: Coluna<ItemCompras> = { rotulo: 'Comprar', valor: (i) => (i.comprar ? 'Sim' : 'Não') };

export function PainelCompras({ dados, escolhas }: { dados: DadosCompras; escolhas: OpcoesReferencia }) {
  const { hoje, meses: MESES } = dados;
  const M = (i: number) => MESES[i].replace('*', '');
  const parcial = MESES[6].endsWith('*');
  const todos = dados.itens;
  const COMPRADORES = dados.compradores;
  const [aba, setAba] = useState(0);
  const [comprador, setComprador] = useState('TODOS');
  const [familia, setFamilia] = useState<string | null>(null);
  const [familiaAcoes, setFamiliaAcoes] = useState<string | null>(null);
  const [faixa, setFaixa] = useState<number | null>(0);
  const [semPedidoPos, setSemPedidoPos] = useState<Posicao>('RUPTURA');
  const [sentido, setSentido] = useState<'up' | 'down'>('up');

  // "Todos" não inclui a Sharlene nem os itens sem comprador (regra do artefato): eles têm filtro próprio.
  const noTodos = (c: string) => c !== SEM_COMPRADOR && !FORA_DO_TODOS.includes(c);
  const noEscopo = (c: string) => (comprador === 'TODOS' ? noTodos(c) : c === comprador);
  const itens = useMemo(() => todos.filter((i) => (comprador === 'TODOS' ? i.comprador !== SEM_COMPRADOR && !FORA_DO_TODOS.includes(i.comprador) : i.comprador === comprador)), [todos, comprador]);
  /** Compradores dos gráficos e do resumo (os que têm nome, como no artefato). */
  const B6 = COMPRADORES.filter((c) => c !== SEM_COMPRADOR);
  /** Compradores das tabelas de Ações: os do escopo. */
  const cb = comprador === 'TODOS' ? COMPRADORES.filter(noTodos) : [comprador];
  const contexto = (extra: [string, string][] = []): [string, string][] => [
    ['Aba', ABAS[aba]],
    ['Comprador', comprador === 'TODOS' ? 'Todos (sem Sharlene e sem comprador)' : comprador],
    ['Posição de', dados.dataEstoque ? dmy(dados.dataEstoque) : '–'],
    ...extra,
  ];
  const titulo = (t: string) => `${t} · ${comprador === 'TODOS' ? 'Todos' : comprador} · posição ${dados.dataEstoque ? dmy(dados.dataEstoque).replace(/\//g, '-') : ''}`;

  const domingo = somaDias(hoje, (7 - new Date(`${hoje}T12:00:00Z`).getUTCDay()) % 7);
  const proxDomingo = somaDias(domingo, 7);

  // Famílias do escopo, das maiores para as menores.
  const familias = useMemo(() => {
    const m = new Map<string, ItemCompras[]>();
    for (const i of itens) m.set(i.familia || '–', [...(m.get(i.familia || '–') ?? []), i]);
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [itens]);
  const famSel = familia && familias.some(([f]) => f === familia) ? familia : null;
  const famA = familiaAcoes && familias.some(([f]) => f === familiaAcoes) ? familiaAcoes : null;
  const okFamA = (i: ItemCompras) => !famA || (i.familia || '–') === famA;

  /* ---------------------------------------------------------------- Visão geral */
  // Igual ao artefato original (pedido de 07/12/2026: manter os indicadores 100% como no HTML, pela continuidade).
  const visaoGeral = () => {
    const pos = (p: Posicao) => conta(itens, (i) => i.posicao === p);
    // Valores em R$ (estoque e venda): em "Todos" entram todos os compradores com nome, inclusive a Sharlene
    // (linha TOTAL do artefato); só os itens sem comprador ficam fora.
    const doValor = todos.filter((i) => (comprador === 'TODOS' ? i.comprador !== SEM_COMPRADOR : i.comprador === comprador));
    const valorMes = (l: ItemCompras[], m: number) => l.reduce((t, i) => t + i.vendasValor[m], 0);
    // Venda do mês: o mês atual (parcial) contra o mês anterior cheio; sem dia útil passado no mês, o último fechado.
    const fechadoKpi = !parcial || dados.diasUteis.mesPassados === 0;
    const [mKpi, mBase] = parcial && fechadoKpi ? [5, 4] : [6, 5];
    const vendaKpi = valorMes(doValor, mKpi);
    const varKpi = pct(vendaKpi, valorMes(doValor, mBase));
    const estoquePos = (p: Posicao) => doValor.filter((i) => i.posicao === p).reduce((t, i) => t + i.estoqueValor, 0);
    const POS6 = POSICOES.filter((p) => p !== 'NOVO');
    const series = comprador === 'TODOS' ? B6 : [comprador];
    const valorComprador = (c: string, m: number) => valorMes(todos.filter((i) => i.comprador === c), m);
    const nomesEvo = [...ORDEM_EVOLUCAO.filter((c) => B6.includes(c)), ...B6.filter((c) => !ORDEM_EVOLUCAO.includes(c))];
    const linhasEvo = nomesEvo.map((c) => ({ nome: c, v: MESES.map((_, m) => valorComprador(c, m)), total: false }));
    const evolucao = [...linhasEvo, { nome: 'TOTAL', v: MESES.map((_, m) => linhasEvo.reduce((t, r) => t + r.v[m], 0)), total: true }];
    type Evo = (typeof evolucao)[number];
    const mostraUltima = !parcial || dados.diasUteis.mesPassados > 0;
    const top = [...itens].sort((a, b) => b.vendas[5] - a.vendas[5]).slice(0, 10);
    return (
      <>
        <h3 className={s.secao}>Posição de estoque</h3>
        <div className={d.kpis}>
          <Kpi rotulo="Itens no escopo" valor={fmt(itens.length)} ctx={comprador === 'TODOS' ? 'sem Sharlene' : undefined} />
          <Kpi rotulo="Ruptura" valor={fmt(pos('RUPTURA'))} cor={COR_POSICAO.RUPTURA} />
          <Kpi rotulo="Crítico" valor={fmt(pos('CRÍTICO'))} cor={COR_POSICAO['CRÍTICO']} />
          <Kpi rotulo="Atenção" valor={fmt(pos('ATENÇÃO'))} cor={COR_POSICAO['ATENÇÃO']} />
          <Kpi rotulo="Estoque" valor={doValor.length ? mi(doValor.reduce((t, i) => t + i.estoqueValor, 0)) : '–'} ctx="R$ · custo de aquisição" cor={COR_POSICAO['ESTOQUE OK']} />
          <Kpi
            rotulo={fechadoKpi ? `Venda de ${M(mKpi)} (fechado)` : 'Venda do mês'}
            valor={doValor.length ? mi(vendaKpi) : '–'}
            ctx={varKpi === null ? 'sem dados' : `${varKpi >= 0 ? '+' : ''}${fmt(varKpi * 100, 1)}% vs. ${M(mBase)}${fechadoKpi ? '' : ' (parcial)'}`}
            cor={COR_POSICAO.EXCESSO}
          />
        </div>
        <div className={d.g2}>
          <Painel titulo="Posição por comprador" sub="nº de itens">
            <Grafico
              data={{ labels: B6, datasets: POSICOES.map((p) => ({ label: p, data: B6.map((c) => conta(todos, (i) => i.comprador === c && i.posicao === p)), backgroundColor: COR_POSICAO[p] })) }}
              options={opcoesGrafico({ empilhado: true })}
            />
          </Painel>
          <Painel titulo="Resumo por comprador">
            <TabelaCompras
              titulo={titulo('Resumo por comprador')}
              contexto={contexto()}
              chave={(r) => r.c}
              linhas={B6.map((c) => ({ c, l: todos.filter((i) => i.comprador === c) }))}
              colunas={[
                { rotulo: 'Comprador', valor: (r) => r.c },
                { rotulo: 'Total', valor: (r) => r.l.length },
                ...POSICOES.map((p) => ({ rotulo: ABREV[p], valor: (r: { l: ItemCompras[] }) => conta(r.l, (i) => i.posicao === p) })),
              ]}
              altura={300}
            />
          </Painel>
        </div>
        <div className={d.g2}>
          <Painel titulo="Estoque por posição" sub="R$ · custo de aquisição">
            <Grafico
              data={{ labels: POS6, datasets: [{ label: 'Estoque', data: POS6.map(estoquePos), backgroundColor: POS6.map((p) => COR_POSICAO[p]) }] }}
              options={opcoesGrafico({ horizontal: true, legenda: false, eixo: (v) => fmt(v / 1e6, 1) + ' mi', dica: reais })}
            />
          </Painel>
          <Painel titulo="Curva × posição">
            <TabelaCompras
              titulo={titulo('Curva x posicao')}
              contexto={contexto()}
              chave={(r) => r.c}
              linhas={CURVAS.map((c) => ({ c, l: itens.filter((i) => i.curva === c) }))}
              colunas={[
                { rotulo: 'Curva', valor: (r) => r.c, mostrar: (r) => <b>{r.c}</b> },
                ...POSICOES.map((p) => ({ rotulo: p.slice(0, 4) + '.', valor: (r: { l: ItemCompras[] }) => conta(r.l, (i) => i.posicao === p) })),
                { rotulo: 'Total', valor: (r) => r.l.length },
              ]}
              altura={300}
            />
          </Painel>
        </div>

        <h3 className={s.secao}>Histórico de vendas</h3>
        <div className={d.g2}>
          <Painel titulo={comprador === 'TODOS' ? 'Venda mensal por comprador' : `Venda mensal · ${comprador}`} sub="R$ · *mês em andamento">
            <Grafico
              data={{
                labels: MESES,
                datasets: series.map((c) => ({ label: c, data: MESES.map((_, m) => valorComprador(c, m)), backgroundColor: COR_SERIES[Math.max(0, B6.indexOf(c)) % COR_SERIES.length] })),
              }}
              options={opcoesGrafico({ empilhado: true, eixo: (v) => fmt(v / 1e6) + ' mi', dica: reais })}
            />
          </Painel>
          <Painel titulo="Unidades vendidas por curva" sub="*mês em andamento">
            <Grafico
              data={{
                labels: MESES,
                datasets: CURVAS.map((c, k) => ({ label: `Curva ${c}`, data: MESES.map((_, m) => itens.filter((i) => i.curva === c).reduce((t, i) => t + i.vendas[m], 0)), backgroundColor: COR_CURVA[k] })),
              }}
              options={opcoesGrafico({ empilhado: true, eixo: (v) => fmt(v / 1e3) + ' mil', dica: (v) => fmt(v) + ' un.' })}
            />
          </Painel>
        </div>
        <Painel titulo="Evolução mensal por comprador" sub="R$ mil">
          <TabelaCompras
            titulo={titulo('Evolucao mensal por comprador (R$ mil)')}
            contexto={contexto()}
            chave={(r) => r.nome}
            fixa={(r) => r.total}
            linhas={evolucao}
            colunas={[
              { rotulo: 'Comprador', valor: (r: Evo) => r.nome },
              ...MESES.map((m, k) => ({ rotulo: m, valor: (r: Evo) => Math.round(r.v[k] / 1e3) })),
              { rotulo: `${M(5)}/${M(4)}`, valor: (r: Evo) => pct(r.v[5], r.v[4]), mostrar: (r: Evo) => <Variacao v={pct(r.v[5], r.v[4])} /> },
              {
                rotulo: `${MESES[6]}/${M(5)}`,
                valor: (r: Evo) => (mostraUltima ? pct(r.v[6], r.v[5]) : null),
                mostrar: (r: Evo) => (mostraUltima ? <Variacao v={pct(r.v[6], r.v[5])} /> : '–'),
              },
            ]}
            altura={360}
          />
        </Painel>
        <Painel titulo={`Maiores vendas do último mês fechado (${M(5)})`} sub="unidades">
          <TabelaCompras
            titulo={titulo(`Maiores vendas ${M(5)}`)}
            contexto={contexto()}
            chave={(i) => i.grupo}
            linhas={top}
            colunas={[
              cCodigo,
              cProduto,
              cCurva,
              { rotulo: M(4), valor: (i) => i.vendas[4] },
              { rotulo: M(5), valor: (i) => i.vendas[5] },
              { rotulo: MESES[6], valor: (i) => i.vendas[6] },
              { rotulo: `${M(5)}/${M(4)}`, valor: (i) => pct(i.vendas[5], i.vendas[4]), mostrar: (i) => <Variacao v={pct(i.vendas[5], i.vendas[4])} /> },
            ]}
          />
        </Painel>
      </>
    );
  };

  /* ---------------------------------------------------------------- Famílias */
  const abaFamilias = () => {
    const lista = famSel ? itens.filter((i) => (i.familia || '–') === famSel) : itens;
    const ordenados = [...lista].sort(
      (a, b) =>
        (a.familia || '').localeCompare(b.familia || '', 'pt-BR') || (ORDEM_CURVA[a.curva] ?? 3) - (ORDEM_CURVA[b.curva] ?? 3) || (a.diasEstoque ?? 1e9) - (b.diasEstoque ?? 1e9),
    );
    const du3 = dados.diasUteis.porMes.slice(3, 6).reduce((t, x) => t + x, 0);
    const semPed = (l: ItemCompras[]) => conta(l, (i) => SEM_PEDIDO_POS.includes(i.posicao) && semPedido(i));
    type Fam = [string, ItemCompras[]];
    return (
      <>
        <div className={d.kpis}>
          <Kpi rotulo="Famílias" valor={fmt(familias.length)} ctx={comprador === 'TODOS' ? 'sem Sharlene' : comprador} />
          <Kpi rotulo="Itens" valor={fmt(itens.length)} />
          <Kpi rotulo="Comprar = Sim" valor={fmt(conta(itens, (i) => i.comprar))} cor={COR_POSICAO['CRÍTICO']} />
          <Kpi rotulo="Em excesso" valor={fmt(conta(itens, (i) => i.posicao === 'EXCESSO'))} cor={COR_POSICAO.EXCESSO} />
          <Kpi rotulo="Sem pedido (rup., crít., aten.)" valor={fmt(semPed(itens))} cor={COR_POSICAO.RUPTURA} />
        </div>
        <Painel titulo="Resumo por família" sub="clique para filtrar os itens">
          <TabelaCompras
            titulo={titulo('Resumo por familia')}
            contexto={contexto()}
            chave={(r: Fam) => r[0]}
            linhas={familias}
            limite={0}
            altura={380}
            onLinha={(r: Fam) => setFamilia(famSel === r[0] ? null : r[0])}
            selecionada={(r: Fam) => r[0] === famSel}
            colunas={[
              { rotulo: 'Família', valor: (r: Fam) => r[0] },
              { rotulo: 'Itens', valor: (r: Fam) => r[1].length },
              {
                rotulo: 'Posição',
                visual: true,
                valor: () => null,
                mostrar: (r: Fam) => (
                  <div className={s.barraPos} title={POSICOES.map((p) => `${p}: ${conta(r[1], (i) => i.posicao === p)}`).join(' · ')}>
                    {POSICOES.map((p) => (
                      <i key={p} style={{ width: `${(conta(r[1], (i) => i.posicao === p) / r[1].length) * 100}%`, background: COR_POSICAO[p] }} />
                    ))}
                  </div>
                ),
              },
              ...POSICOES.map((p) => ({ rotulo: ABREV[p], valor: (r: Fam) => conta(r[1], (i) => i.posicao === p) })),
              { rotulo: 'Comprar', valor: (r: Fam) => conta(r[1], (i) => i.comprar) },
              { rotulo: 'Sem pedido', valor: (r: Fam) => semPed(r[1]) },
            ]}
          />
        </Painel>
        <Painel
          titulo={`${famSel ?? 'Todos os itens'} (${fmt(lista.length)})`}
          acao={
            famSel && (
              <button className={d.botao} onClick={() => setFamilia(null)}>
                Limpar família
              </button>
            )
          }
        >
          <TabelaCompras
            titulo={titulo(famSel ? `Itens ${famSel}` : 'Todos os itens')}
            contexto={contexto([['Família', famSel ?? 'Todas']])}
            chave={(i) => i.grupo}
            linhas={ordenados}
            altura={520}
            colunas={[
              cCodigo,
              cProduto,
              { rotulo: 'Família', valor: (i) => i.familia || null },
              cComp,
              cCurva,
              cPosicaoSP,
              cDias,
              cPend,
              { rotulo: `Venda ${M(3)}`, valor: (i) => i.vendas[3] },
              { rotulo: `Venda ${M(4)}`, valor: (i) => i.vendas[4] },
              { rotulo: `Venda ${M(5)}`, valor: (i) => i.vendas[5] },
              { rotulo: `Venda ${M(6)}${parcial ? ' (parcial)' : ''}`, valor: (i) => i.vendas[6] },
              { rotulo: 'Média diária 3 meses', valor: (i) => (du3 ? (i.vendas[3] + i.vendas[4] + i.vendas[5]) / du3 : null), casas: 2 },
              cComprar,
            ]}
          />
        </Painel>
      </>
    );
  };

  /* ---------------------------------------------------------------- Ações de compra */
  const abaAcoes = () => {
    const b = famA ? itens.filter(okFamA) : itens;
    const ch = dados.chegadas.filter((c) => noEscopo(c.comprador) && (!famA || (c.familia || '–') === famA));
    const codigos = (l: Chegada[]) => new Set(l.map((c) => c.codigo)).size;
    const doDia = ch.filter((c) => c.data === hoje);
    const semana = ch.filter((c) => c.data >= hoje && c.data <= domingo);
    const comprar = b.filter((i) => i.comprar);
    const sp = (p: Posicao) => conta(b, (i) => i.posicao === p && semPedido(i));
    const naFaixa = (i: ItemCompras, k: number) =>
      k === 6 ? i.mediaDiaria === 0 : i.mediaDiaria !== 0 && i.diasEstoque !== null && i.diasEstoque > FAIXAS[k][1] && i.diasEstoque <= FAIXAS[k][2];
    const daFaixa =
      faixa === null
        ? []
        : b
            .filter((i) => naFaixa(i, faixa))
            .sort((x, y) => ORDEM_CURVA[x.curva] - ORDEM_CURVA[y.curva] || (x.diasEstoque ?? 1e9) - (y.diasEstoque ?? 1e9) || y.estoque - x.estoque);
    const listaCompra = [...comprar].sort((x, y) => ORDEM_CURVA[x.curva] - ORDEM_CURVA[y.curva] || (x.diasComPendentes ?? 1e9) - (y.diasComPendentes ?? 1e9));
    const semPedLista = b
      .filter((i) => i.posicao === semPedidoPos && semPedido(i))
      .sort((x, y) => ORDEM_CURVA[x.curva] - ORDEM_CURVA[y.curva] || (x.diasEstoque ?? 1e9) - (y.diasEstoque ?? 1e9));
    const blocos: [string, Chegada[]][] = [
      ['Hoje', doDia],
      ['Até domingo', ch.filter((c) => c.data > hoje && c.data <= domingo)],
      ['Próx. semana', ch.filter((c) => c.data > domingo && c.data <= proxDomingo)],
      ['Depois', ch.filter((c) => c.data > proxDomingo)],
    ];
    const atual = dados.atipicaMesAtual;
    type Atip = { i: ItemCompras; v: number };
    const atipicos: Atip[] = b
      .filter((i) => i.atipica === sentido)
      .map((i) => ({ i, v: i.mediaBase ? (i.comparado - i.mediaBase) / i.mediaBase : 0 }))
      .sort((x, y) => Math.abs(y.v) - Math.abs(x.v));
    const ctxA: [string, string][] = [['Família (Ações de compra)', famA ?? 'Todas']];
    return (
      <>
        <div className={s.filtroAba}>
          <div className={d.campo}>
            <span className="rotulo">Família</span>
            <select value={famA ?? ''} onChange={(e) => setFamiliaAcoes(e.target.value || null)}>
              <option value="">Todas as famílias</option>
              {[...familias]
                .sort((x, y) => x[0].localeCompare(y[0], 'pt-BR'))
                .map(([f, l]) => (
                  <option key={f} value={f}>
                    {f} ({l.length})
                  </option>
                ))}
            </select>
          </div>
          {famA && (
            <button className={d.botao} onClick={() => setFamiliaAcoes(null)}>
              Limpar família
            </button>
          )}
          {famA && <span className={d.painelSub}>Filtrando toda a aba pela família selecionada</span>}
        </div>
        <div className={d.kpis}>
          <Kpi rotulo="Comprar = Sim" valor={fmt(comprar.length)} ctx={`de ${fmt(b.length)}`} cor={COR_POSICAO['CRÍTICO']} />
          <Kpi rotulo="Ruptura sem pedido" valor={fmt(sp('RUPTURA'))} ctx={`de ${fmt(conta(b, (i) => i.posicao === 'RUPTURA'))}`} cor={COR_POSICAO.RUPTURA} />
          <Kpi rotulo="Crítico sem pedido" valor={fmt(sp('CRÍTICO'))} ctx={`de ${fmt(conta(b, (i) => i.posicao === 'CRÍTICO'))}`} cor={COR_POSICAO['CRÍTICO']} />
          <Kpi rotulo="Atenção sem pedido" valor={fmt(sp('ATENÇÃO'))} ctx={`de ${fmt(conta(b, (i) => i.posicao === 'ATENÇÃO'))}`} cor={COR_POSICAO['ATENÇÃO']} />
          <Kpi rotulo="Chegam hoje" valor={fmt(codigos(doDia))} ctx="códigos" cor={COR_POSICAO['ESTOQUE OK']} />
          <Kpi rotulo="Chegam na semana" valor={fmt(codigos(semana))} ctx={`códigos · até ${dm(domingo)}`} cor={COR_POSICAO['ESTOQUE OK']} />
        </div>

        <h3 className={s.secao}>Itens sem pedido</h3>
        <div className={d.g2}>
          <Painel titulo="Itens sem pedido pendente por comprador">
            <TabelaCompras
              titulo={titulo('Itens sem pedido por comprador')}
              contexto={contexto(ctxA)}
              chave={(c: string) => c}
              linhas={cb}
              colunas={[
                { rotulo: 'Comprador', valor: (c: string) => c },
                ...SEM_PEDIDO_POS.map((p) => ({ rotulo: NOME_POS[p], valor: (c: string) => conta(todos, (i) => i.comprador === c && i.posicao === p && semPedido(i) && okFamA(i)) })),
              ]}
              altura={300}
            />
          </Painel>
          <Painel
            titulo="Ruptura, crítico e atenção sem pedido"
            acao={
              <div className={d.segmentado}>
                {SEM_PEDIDO_POS.map((p) => (
                  <button key={p} aria-pressed={semPedidoPos === p} onClick={() => setSemPedidoPos(p)}>
                    {NOME_POS[p]}
                  </button>
                ))}
              </div>
            }
          >
            <TabelaCompras
              titulo={titulo(`${NOME_POS[semPedidoPos]} sem pedido`)}
              contexto={contexto([...ctxA, ['Sem pedido · posição', NOME_POS[semPedidoPos]]])}
              chave={(i) => i.grupo}
              linhas={semPedLista}
              altura={300}
              colunas={[cCodigo, cProduto, { rotulo: 'Pedido', valor: () => 'Sem pedido' }, cComp, cCurva, cEstoque, cDias, cComprar]}
            />
          </Painel>
        </div>

        <h3 className={s.secao}>Necessidade de compra</h3>
        <div className={d.g2}>
          <Painel titulo="Comprar = Sim por comprador e curva">
            <TabelaCompras
              titulo={titulo('Comprar = Sim por comprador e curva')}
              contexto={contexto(ctxA)}
              chave={(c: string) => c}
              linhas={cb}
              colunas={[
                { rotulo: 'Comprador', valor: (c: string) => c },
                ...CURVAS.map((v) => ({ rotulo: v, valor: (c: string) => conta(todos, (i) => i.comprador === c && i.comprar && i.curva === v && okFamA(i)) })),
                { rotulo: 'Total', valor: (c: string) => conta(todos, (i) => i.comprador === c && i.comprar && okFamA(i)) },
              ]}
              altura={300}
            />
          </Painel>
          <Painel titulo="Dias de estoque" sub="nº de itens · clique numa barra">
            <Grafico
              data={{
                labels: [...FAIXAS.map((f) => f[0]), 'Sem venda'],
                datasets: [
                  {
                    label: 'Itens',
                    data: [0, 1, 2, 3, 4, 5, 6].map((k) => conta(b, (i) => naFaixa(i, k))),
                    backgroundColor: COR_FAIXA.map((c, k) => (faixa === null || faixa === k ? c : c + '55')),
                  },
                ],
              }}
              options={opcoesGrafico({ legenda: false, onClick: (k) => setFaixa(faixa === k ? null : k) })}
            />
          </Painel>
        </div>
        <Painel
          titulo={
            faixa === null
              ? 'Itens da faixa'
              : `${faixa === 6 ? 'Itens sem venda (média diária zero)' : `Itens com ${FAIXAS[faixa][0].replace(' d', '')} dias de estoque`} (${fmt(daFaixa.length)})`
          }
        >
          {faixa === null ? (
            <div className={d.vazio}>Clique numa barra do gráfico de dias de estoque para listar os itens.</div>
          ) : (
            <TabelaCompras
              titulo={titulo(faixa === 6 ? 'Itens sem venda' : `Dias de estoque ${FAIXAS[faixa][0]}`)}
              contexto={contexto([...ctxA, ['Faixa de dias de estoque', faixa === 6 ? 'Sem venda' : FAIXAS[faixa][0]]])}
              chave={(i) => i.grupo}
              linhas={daFaixa}
              colunas={[cCodigo, cProduto, cComp, cCurva, cPosicaoSimples, cEstoque, cDias, cDiasPend, cPend, cComprar]}
            />
          )}
        </Painel>
        <Painel titulo="Lista de compra" sub="ordenada por curva e dias de estoque + pendentes">
          <TabelaCompras
            titulo={titulo('Lista de compra')}
            contexto={contexto(ctxA)}
            chave={(i) => i.grupo}
            linhas={listaCompra}
            colunas={[
              cCodigo,
              cProduto,
              cCurva,
              cComp,
              cPosicaoSP,
              cDias,
              cDiasPend,
              cPend,
              { rotulo: 'Fornecedor', valor: (i) => i.fornecedor || null },
              { rotulo: 'LT', valor: (i) => i.leadTime },
              { rotulo: 'Sugestão', valor: (i) => i.sugestao },
            ]}
          />
        </Painel>

        <h3 className={s.secao}>Previsão de chegada</h3>
        <div className={d.g2}>
          <Painel titulo="Chegadas previstas" sub="nº de códigos">
            <Grafico
              data={{ labels: blocos.map((x) => x[0]), datasets: [{ label: 'Códigos', data: blocos.map((x) => codigos(x[1])), backgroundColor: '#17594a' }] }}
              options={opcoesGrafico({ legenda: false })}
            />
          </Painel>
          <Painel titulo="Chegadas de hoje até domingo">
            <TabelaCompras
              titulo={titulo('Chegadas de hoje ate domingo')}
              contexto={contexto(ctxA)}
              chave={(c: Chegada, k) => `${c.codigo}-${c.data}-${k}`}
              linhas={semana}
              altura={300}
              vazio="Nenhuma chegada prevista até domingo."
              colunas={[
                { rotulo: 'Data', valor: (c: Chegada) => c.data, mostrar: (c: Chegada) => dm(c.data) },
                { rotulo: 'Código', valor: (c: Chegada) => c.codigo },
                { rotulo: 'Produto', valor: (c: Chegada) => c.descricao },
                { rotulo: 'Comp.', valor: (c: Chegada) => c.comprador },
                { rotulo: 'Fornecedor', valor: (c: Chegada) => c.fornecedor || null },
                { rotulo: 'Pend.', valor: (c: Chegada) => c.quantidade },
              ]}
            />
          </Painel>
        </div>

        <h3 className={s.secao}>Venda atípica</h3>
        <Painel
          titulo={
            atual
              ? `Mês atual projetado (${M(6)}) × média de ${M(0)} a ${M(5)}`
              : `Último mês fechado (${M(5)}) × média de ${M(0)} a ${M(4)} · o mês atual entra a partir do 5º dia útil`
          }
          acao={
            <div className={d.segmentado}>
              <button aria-pressed={sentido === 'up'} onClick={() => setSentido('up')}>
                Para cima
              </button>
              <button aria-pressed={sentido === 'down'} onClick={() => setSentido('down')}>
                Para baixo
              </button>
            </div>
          }
        >
          <TabelaCompras
            titulo={titulo(`Venda atipica ${sentido === 'up' ? 'para cima' : 'para baixo'}`)}
            contexto={contexto([...ctxA, ['Venda atípica', sentido === 'up' ? 'Para cima' : 'Para baixo']])}
            chave={(x: Atip) => x.i.grupo}
            linhas={atipicos}
            colunas={[
              { rotulo: 'Cód.', valor: (x: Atip) => x.i.codigo, mostrar: (x: Atip) => mostrarCodigo(x.i) },
              { rotulo: 'Produto', valor: (x: Atip) => x.i.descricao },
              { rotulo: 'Curva', valor: (x: Atip) => x.i.curva },
              { rotulo: 'Comp.', valor: (x: Atip) => x.i.comprador },
              { rotulo: atual ? `Média ${M(0)}–${M(5)}` : `Média ${M(0)}–${M(4)}`, valor: (x: Atip) => Math.round(x.i.mediaBase) },
              { rotulo: atual ? `Projeção ${M(6)}` : `Venda ${M(5)}`, valor: (x: Atip) => Math.round(x.i.comparado) },
              {
                rotulo: 'Variação',
                valor: (x: Atip) => x.v,
                mostrar: (x: Atip) => (
                  <span className={sentido === 'up' ? s.sobe : s.desce}>
                    {x.v > 0 ? '+' : ''}
                    {fmt(x.v * 100)}%
                  </span>
                ),
              },
            ]}
          />
        </Painel>
      </>
    );
  };

  /* ---------------------------------------------------------------- Excesso e encalhados */
  const abaExcesso = () => {
    const ex = itens.filter((i) => i.posicao === 'EXCESSO').sort((a, b) => (b.diasEstoque ?? 0) - (a.diasEstoque ?? 0));
    const en = itens.filter((i) => i.encalhe).sort((a, b) => b.estoque - a.estoque);
    const corEncalhe: Record<string, string> = { ENCALHADO: COR_POSICAO['CRÍTICO'], 'SEM GIRO': COR_POSICAO.RUPTURA, 'ENTRADA ANTIGA': COR_POSICAO['VENDA CASADA'] };
    const diaTela = dados.dataEstoque ?? hoje;
    const dias = (iso: string) => Math.round((Date.parse(diaTela) - Date.parse(iso)) / 864e5);
    return (
      <>
        <div className={d.kpis}>
          <Kpi rotulo="Itens em excesso" valor={fmt(ex.length)} ctx={`de ${fmt(itens.length)}`} cor={COR_POSICAO.EXCESSO} />
          <Kpi rotulo="Excesso com pedido pendente" valor={fmt(conta(ex, (i) => i.pendentes > 0))} cor={COR_POSICAO.RUPTURA} />
          <Kpi rotulo="Encalhados" valor={fmt(conta(en, (i) => i.encalhe === 'ENCALHADO'))} cor={COR_POSICAO['CRÍTICO']} />
          <Kpi rotulo="Sem giro" valor={fmt(conta(en, (i) => i.encalhe === 'SEM GIRO'))} ctx="venda em até 2 de 7 meses" cor={COR_POSICAO['ATENÇÃO']} />
          <Kpi rotulo="Entrada antiga" valor={fmt(conta(en, (i) => i.encalhe === 'ENTRADA ANTIGA'))} ctx="180 dias ou mais" cor={COR_POSICAO['VENDA CASADA']} />
        </div>
        <h3 className={s.secao}>Excesso de estoque</h3>
        <Painel titulo="Itens em excesso" sub="ordenados por dias de estoque">
          <TabelaCompras
            titulo={titulo('Itens em excesso')}
            contexto={contexto()}
            chave={(i) => i.grupo}
            linhas={ex}
            colunas={[
              cCodigo,
              cProduto,
              cComp,
              cCurva,
              cEstoque,
              { rotulo: 'Pend.', valor: (i) => i.pendentes, mostrar: (i) => (i.pendentes > 0 ? <span className={s.sobe}>{fmt(i.pendentes)}</span> : '0') },
              cDias,
              { rotulo: 'Média mensal', valor: (i) => Math.round(i.mediaBase) },
              { rotulo: `Venda ${M(5)}`, valor: (i) => i.vendas[5] },
              { rotulo: `Venda ${MESES[6]}`, valor: (i) => i.vendas[6] },
            ]}
          />
        </Painel>
        <h3 className={s.secao}>Encalhados e estoque antigo</h3>
        <Painel titulo="Encalhados, sem giro e entrada antiga" sub="ordenados por estoque">
          <TabelaCompras
            titulo={titulo('Encalhados, sem giro e entrada antiga')}
            contexto={contexto()}
            chave={(i) => i.grupo}
            linhas={en}
            colunas={[
              cCodigo,
              cProduto,
              cComp,
              cCurva,
              {
                rotulo: 'Critério',
                valor: (i) => i.encalhe,
                mostrar: (i) =>
                  i.encalhe && (
                    <span className={s.tag} style={{ background: corEncalhe[i.encalhe] }}>
                      {i.encalhe}
                    </span>
                  ),
              },
              cEstoque,
              { rotulo: 'Última entrada', valor: (i) => i.ultimaEntrada, mostrar: (i) => (i.ultimaEntrada ? `${dmy(i.ultimaEntrada)} (${dias(i.ultimaEntrada)} d)` : '–') },
              { rotulo: 'Sem venda (dias)', valor: (i) => i.semVendaDias },
              { rotulo: 'Meses com venda', valor: (i) => i.mesesComVenda, mostrar: (i) => `${i.mesesComVenda} de 7` },
              { rotulo: 'Venda 7 meses', valor: (i) => i.vendas.reduce((t, q) => t + q, 0) },
            ]}
          />
        </Painel>
        <h3 className={s.secao}>Sugestão de venda</h3>
        <Painel titulo="Clientes que mais compraram os itens desta aba" sub="por item e por vendedora">
          <div className={d.vazio}>
            Ainda não disponível no sistema: depende dos clientes e vendedoras por item (até 5 clientes ativos que compraram o item ou outro do mesmo grupo
            nos últimos 24 meses). Esses dados vêm do SIG2000 e entram numa próxima etapa da coleta.
          </div>
        </Painel>
      </>
    );
  };

  /* ---------------------------------------------------------------- Premissas */
  const premissas = () => {
    const du = dados.diasUteis;
    return (
      <Painel titulo="Premissas">
        <div className={s.premissas}>
          <p>
            Todos os números usam o agrupamento do <b>Código Compras</b> (grupo IQS: cada grupo conta uma vez). O código e o nome exibidos são os do item
            com maior quantidade pendente do grupo; sem pendente, os do item de maior venda (soma das unidades dos 7 meses). Comprador, família, Código
            Compras, Venda Casada e NOVO (coluna Observação) vêm do cadastro da planilha; estoque, pendentes, vendas, previsão, última entrada/venda,
            fornecedor e custo vêm do SIG2000. A curva ABC é calculada pelo valor vendido nos 7 meses (A até 80% do total, B até 95%, C o resto).
            &quot;Todos&quot; não inclui a Sharlene nem itens sem comprador, que têm filtro próprio. Estoque em R$ = estoque × custo de aquisição. Previsão
            de chegada: data de entrega por item, contada por código, só de hoje em diante; semana = hoje ({dm(hoje)}) até {dm(domingo)} (domingo).
            &quot;Sem pedido&quot; = pendentes iguais a zero.
          </p>
          <p>
            <b>Posição de estoque</b> (faixas da empresa, em dias de estoque do grupo): Ruptura &lt; 1 dia ou estoque zero · Crítico 1 a 9 · Atenção 10 a 39 ·
            Estoque OK 40 a 64 · Excesso 65 ou mais. Venda Casada e NOVO seguem a marcação do cadastro; item encalhado ou com estoque e sem venda conta como
            Estoque OK.
          </p>
          <p>
            <b>Dias úteis</b>: sem sábados, domingos, feriados nacionais e do Rio de Janeiro. Média diária = vendas dos 3 últimos meses fechados + mês atual ÷
            dias úteis do período ({du.media} dias úteis). Na aba Famílias, a Média diária 3 meses = total vendido nos 3 meses fechados ÷ dias úteis deles (
            {du.porMes.slice(3, 6).reduce((t, x) => t + x, 0)} dias úteis), sem o mês atual. Comprar? e sugestão usam lead time de 40 dias + 5 de margem
            para todos os itens; a coluna LT mostra o prazo de movimentação do comprador na planilha. Dias de estoque: itens com média diária zero ficam na
            faixa &quot;Sem venda&quot;.
          </p>
          <p>
            <b>Venda atípica</b>: até o 5º dia útil do mês compara o último mês fechado com a média e o desvio-padrão dos 5 meses anteriores; depois, a
            projeção do mês atual com os 6 meses fechados. Para cima: ≥ média + 2 desvios e ≥ 130% da média. Para baixo: ≤ média − 2 desvios e ≤ 70% da
            média. Só itens com média ≥ 10 un/mês e venda em 3 meses ou mais.
          </p>
          <p>
            <b>Encalhado e estoque antigo</b>: ENCALHADO = estoque positivo, sem pedido pendente, sem venda no mês atual e venda em menos de 2 dos 7 meses.
            SEM GIRO = estoque positivo e venda em no máximo 2 dos 7 meses. ENTRADA ANTIGA = estoque positivo, última entrada há 180 dias ou mais e venda
            em no máximo 4 dos 7 meses. Itens com posição NOVO ficam fora.
          </p>
        </div>
      </Painel>
    );
  };

  return (
    <>
      <div className={d.faixaInfo}>
        Posição de {dados.dataEstoque ? dmy(dados.dataEstoque) : '–'}
        {dados.referencia.tipo === 'mes' && !parcial && <> (fechamento do mês)</>} · {todos.length} grupos (Código Compras)
        {dados.historico && (
          <>
            {' '}
            · <strong>pendentes, chegadas e custo são os de hoje</strong> (a coleta não guarda o histórico deles)
          </>
        )}
        {dados.ultimoCadastro && (
          <>
            {' '}
            · cadastro: {dados.ultimoCadastro.arquivo} ({dmy(dados.ultimoCadastro.em.slice(0, 10))})
          </>
        )}
        {dados.ultimaColeta && <> · SIG2000 atualizado em {new Date(dados.ultimaColeta).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}</>}
      </div>
      <div className={d.filtros}>
        <SeletorReferencia referencia={dados.referencia} hoje={hoje} opcoes={escolhas} />
        <div className={d.campo}>
          <span className="rotulo">Comprador</span>
          <div className={d.segmentado}>
            {['TODOS', ...COMPRADORES].map((c) => (
              <button
                key={c}
                aria-pressed={comprador === c}
                onClick={() => {
                  setComprador(c);
                  setFamilia(null);
                }}
              >
                {c === 'TODOS' ? 'Todos' : c}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className={d.abas} role="tablist">
        {ABAS.map((a, i) => (
          <button key={a} className={d.aba} role="tab" aria-selected={aba === i} onClick={() => setAba(i)}>
            {a}
          </button>
        ))}
      </div>

      <div className={d.conteudo}>
        {aba === 0 && visaoGeral()}
        {aba === 1 && abaFamilias()}
        {aba === 2 && abaAcoes()}
        {aba === 3 && abaExcesso()}
        {premissas()}
      </div>
    </>
  );
}
