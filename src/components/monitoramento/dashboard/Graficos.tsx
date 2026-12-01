'use client';

import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
  type ChartDataset,
  type ChartOptions,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';
import { SEMAFORO } from '@/lib/monitoramento/regras/config';
import { COR } from '@/lib/ui/cores';
import s from './dashboard.module.css';

ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, Tooltip, Legend);
ChartJS.defaults.font.family = "'Source Sans 3', 'Segoe UI', sans-serif";
ChartJS.defaults.font.size = 11;
ChartJS.defaults.color = COR.textoSec;

function opcoes(pct: boolean, legenda: boolean): ChartOptions<'bar' | 'line'> {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: legenda, position: 'top', align: 'start', labels: { boxWidth: 10, boxHeight: 10, useBorderRadius: false } },
      tooltip: {
        cornerRadius: 0,
        callbacks: pct ? { label: (c) => `${c.dataset.label}: ${Number(c.raw).toFixed(1).replace('.', ',')}%` } : undefined,
      },
    },
    scales: {
      x: { grid: { display: false }, border: { color: COR.borda } },
      y: {
        beginAtZero: !pct,
        grid: { color: COR.borda },
        border: { display: false },
        ticks: pct ? { callback: (v) => `${v}%` } : undefined,
      },
    },
  };
}

export function GraficoPedidosRealizadas({ rotulos, pedidos, realizadas }: { rotulos: string[]; pedidos: number[]; realizadas: number[] }) {
  return (
    <div className={s.grafico}>
      <Bar
        options={opcoes(false, true) as ChartOptions<'bar'>}
        data={{
          labels: rotulos,
          datasets: [
            { label: 'Pedidos', data: pedidos, backgroundColor: COR.cinza, borderRadius: 0, maxBarThickness: 36 },
            { label: 'Realizadas', data: realizadas, backgroundColor: COR.teal700, borderRadius: 0, maxBarThickness: 36 },
          ],
        }}
      />
    </div>
  );
}

/**
 * Linha por dia com a regra de falhas (pedido do usuário, 17/11/2026):
 *  - dias seguidos com operação: linha verde contínua;
 *  - passando por dia(s) sem operação: linha verde TRACEJADA ligando os pontos;
 *  - quando o dia que faltava é importado depois, ele entra no lugar e a linha volta a ser contínua.
 * Pontualidade & Entrega: pontos e linha coloridos pelo semáforo (a linha troca de cor ao cruzar 98% e 95%).
 */
export function GraficoLinhaDias(props: {
  rotulos: string[];
  valores: (number | null)[];
  tipo: 'eficiencia' | 'numero';
  rotulo: string;
  detalhe?: (i: number) => string;
  /** Só para tipo "numero": eixo fixo de 0 até este valor (passa dele só se algum valor for maior). */
  teto?: number;
}) {
  const pct = props.tipo === 'eficiencia';
  const dados = props.valores.map((v) => (v === null ? null : pct ? +(v * 100).toFixed(2) : v));
  const op = opcoes(pct, true) as ChartOptions<'line'>;
  op.spanGaps = true;
  const valores = dados.filter((v): v is number => v !== null);
  if (!pct) {
    // Margem de 10% acima e abaixo dos valores: a linha nunca encosta no teto nem no piso do eixo.
    const menor = valores.length ? Math.min(...valores) : 0;
    const maior = valores.length ? Math.max(...valores) : 10;
    // Com `teto` (ex.: pedidos por dia, 0–1000): eixo fixo de 0 até o teto; só passa dele
    // quando algum valor for maior, e aí ganha 10% de folga.
    const y = props.teto
      ? { min: 0, max: maior > props.teto ? Math.ceil((maior * 1.1) / 100) * 100 : props.teto }
      : { min: Math.max(0, Math.floor(menor * 0.9)), max: Math.ceil(maior * 1.1) || 10 };
    op.scales = {
      ...op.scales,
      y: { ...op.scales!.y, beginAtZero: false, ...y, ticks: { precision: 0 } },
    } as ChartOptions<'line'>['scales'];
  }
  if (pct) {
    // Eixo de 90% até um pouco acima de 100%, para os pontos em 100% não encostarem no teto.
    // Desce mais só se algum dia ficar abaixo de 90% (com folga). Marcas acima de 100% não aparecem.
    const menor = valores.length ? Math.min(...valores) : 100;
    op.scales = {
      ...op.scales,
      y: {
        ...op.scales!.y,
        min: Math.min(90, Math.floor(menor * 0.98)),
        max: 101,
        ticks: { callback: (v: string | number) => (Number(v) <= 100 ? `${v}%` : '') },
      },
    } as ChartOptions<'line'>['scales'];
  }
  op.plugins!.tooltip = {
    ...op.plugins!.tooltip,
    callbacks: {
      ...op.plugins!.tooltip!.callbacks,
      label: (c) => (c.raw === null ? '' : `${c.dataset.label}: ${pct ? `${Number(c.raw).toFixed(1).replace('.', ',')}%` : Number(c.raw).toLocaleString('pt-BR')}`),
      footer: (itens) => (props.detalhe && itens[0] ? props.detalhe(itens[0].dataIndex) : ''),
    },
  };
  const corPonto = (v: number | null) =>
    v === null || !pct ? COR.verde : v / 100 >= SEMAFORO.verde ? COR.verde : v / 100 >= SEMAFORO.amarelo ? COR.amarelo : COR.vermelho;

  const datasets: ChartDataset<'line', (number | null)[]>[] = [
    {
      label: props.rotulo,
      data: dados,
      // Pontualidade & Entrega: a linha muda de cor exatamente onde cruza a meta (98%) e o limite (95%).
      borderColor: pct
        ? (ctx) => {
            const { chart } = ctx;
            const area = chart.chartArea;
            if (!area) return COR.verde;
            const y = chart.scales.y;
            const pos = (v: number) => Math.min(1, Math.max(0, (y.getPixelForValue(v) - area.top) / (area.bottom - area.top || 1)));
            const meta = pos(SEMAFORO.verde * 100);
            const limite = pos(SEMAFORO.amarelo * 100);
            const g = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
            g.addColorStop(0, COR.verde);
            g.addColorStop(meta, COR.verde);
            g.addColorStop(meta, COR.amarelo);
            g.addColorStop(limite, COR.amarelo);
            g.addColorStop(limite, COR.vermelho);
            g.addColorStop(1, COR.vermelho);
            return g;
          }
        : COR.verde,
      backgroundColor: dados.map(corPonto),
      pointBorderColor: dados.map(corPonto),
      borderWidth: 2,
      pointRadius: 4,
      pointHoverRadius: 6,
      pointStyle: 'rect',
      tension: 0,
      segment: { borderDash: (ctx) => (ctx.p1DataIndex - ctx.p0DataIndex > 1 ? [6, 4] : undefined) },
    },
  ];
  if (pct) {
    // Referências em cinza/vermelho pontilhado, para não confundir com o tracejado verde das falhas.
    datasets.push(
      { label: `Meta ${SEMAFORO.verde * 100}%`, data: props.rotulos.map(() => SEMAFORO.verde * 100), borderColor: COR.cinza, borderWidth: 1, borderDash: [2, 3], pointRadius: 0, pointHoverRadius: 0 },
      { label: `Limite ${SEMAFORO.amarelo * 100}%`, data: props.rotulos.map(() => SEMAFORO.amarelo * 100), borderColor: COR.vermelho, borderWidth: 1, borderDash: [2, 3], pointRadius: 0, pointHoverRadius: 0 },
    );
  }
  return (
    <div className={s.grafico}>
      <Line options={op} data={{ labels: props.rotulos, datasets }} />
    </div>
  );
}

/** Financeiro por dia (regra 51): entradas, custo total e valor líquido, em reais. */
export function GraficoFinanceiroDias({ rotulos, entradas, custos, liquido }: { rotulos: string[]; entradas: number[]; custos: number[]; liquido: number[] }) {
  const op = opcoes(false, true) as ChartOptions<'bar'>;
  const real = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  op.plugins = { ...op.plugins, tooltip: { cornerRadius: 0, callbacks: { label: (c) => `${c.dataset.label}: ${real(Number(c.raw))}` } } };
  op.scales = { ...op.scales, y: { ...op.scales!.y, ticks: { callback: (v) => real(Number(v)) } } } as ChartOptions<'bar'>['scales'];
  return (
    <div className={s.grafico}>
      <Bar
        options={op}
        data={{
          labels: rotulos,
          datasets: [
            { label: 'Entradas', data: entradas, backgroundColor: COR.teal700, borderRadius: 0, maxBarThickness: 28 },
            { label: 'Custo total', data: custos, backgroundColor: COR.vermelho, borderRadius: 0, maxBarThickness: 28 },
            { label: 'Líquido', data: liquido, backgroundColor: COR.verde, borderRadius: 0, maxBarThickness: 28 },
          ],
        }}
      />
    </div>
  );
}

/** Linha de um valor em R$ por dia (aba Financeiro): entradas em verde ou custo total em vermelho, cada um com a sua escala. */
export function GraficoFinanceiroLinha({ rotulos, valores, rotulo, cor }: { rotulos: string[]; valores: number[]; rotulo: string; cor: string }) {
  const op = opcoes(false, false) as ChartOptions<'line'>;
  const real = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  op.plugins = { ...op.plugins, tooltip: { cornerRadius: 0, mode: 'index', intersect: false, callbacks: { label: (c) => `${c.dataset.label}: ${real(Number(c.raw))}` } } };
  op.scales = { ...op.scales, y: { ...op.scales!.y, beginAtZero: false, ticks: { callback: (v) => real(Number(v)) } } } as ChartOptions<'line'>['scales'];
  const serie = (label: string, data: number[], cor: string) => ({
    label,
    data,
    borderColor: cor,
    backgroundColor: cor,
    borderWidth: 2,
    pointRadius: 3,
    pointHoverRadius: 5,
    pointStyle: 'rect' as const,
    tension: 0,
  });
  return (
    <div className={s.grafico}>
      <Line options={op} data={{ labels: rotulos, datasets: [serie(rotulo, valores, cor)] }} />
    </div>
  );
}

/** Devoluções no tempo (aba Devoluções, visão mensal): barras empilhadas de reentregas (marrom) e cancelamentos (vermelho). */
export function GraficoDevolucoesTempo({ rotulos, reentregas, cancelamentos }: { rotulos: string[]; reentregas: number[]; cancelamentos: number[] }) {
  const op = opcoes(false, true) as ChartOptions<'bar'>;
  op.scales = {
    ...op.scales,
    x: { ...op.scales!.x, stacked: true },
    y: { ...op.scales!.y, stacked: true, beginAtZero: true, ticks: { precision: 0 } },
  } as ChartOptions<'bar'>['scales'];
  op.plugins = { ...op.plugins, tooltip: { cornerRadius: 0, mode: 'index', intersect: false } };
  return (
    <div className={s.grafico}>
      <Bar
        options={op}
        data={{
          labels: rotulos,
          datasets: [
            { label: 'Reentregas', data: reentregas, backgroundColor: COR.amarelo, borderRadius: 0, maxBarThickness: 32 },
            { label: 'Cancelamentos', data: cancelamentos, backgroundColor: COR.vermelho, borderRadius: 0, maxBarThickness: 32 },
          ],
        }}
      />
    </div>
  );
}

/** Formato do valor nos gráficos do Comparativo. */
type FormatoGrafico = 'num' | 'moeda' | 'pct';
const fmtGrafico = (f: FormatoGrafico, v: number) =>
  f === 'moeda'
    ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
    : f === 'pct'
      ? `${(v * 100).toFixed(1).replace('.', ',')}%`
      : v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/** Comparativo: o mesmo indicador nos períodos A (cinza) e B (teal), sobrepostos no mesmo eixo. */
export function GraficoSobreposto(props: { rotulos: string[]; a: (number | null)[]; b: (number | null)[]; nomeA: string; nomeB: string; formato: FormatoGrafico; barras?: boolean; semLetras?: boolean }) {
  const op = opcoes(false, true) as ChartOptions<'line'>;
  op.plugins = {
    ...op.plugins,
    tooltip: { cornerRadius: 0, mode: 'index', intersect: false, callbacks: { label: (c) => (c.raw === null ? '' : `${c.dataset.label}: ${fmtGrafico(props.formato, Number(c.raw))}`) } },
  };
  op.scales = { ...op.scales, y: { ...op.scales!.y, beginAtZero: props.formato !== 'pct', ticks: { callback: (v) => fmtGrafico(props.formato, Number(v)) } } } as ChartOptions<'line'>['scales'];
  const serie = (label: string, data: (number | null)[], cor: string) => ({
    label,
    data,
    borderColor: cor,
    backgroundColor: cor,
    borderWidth: 2,
    pointRadius: 3,
    pointHoverRadius: 5,
    pointStyle: 'rect' as const,
    tension: 0,
    spanGaps: true,
    borderRadius: 0,
    maxBarThickness: 18,
  });
  const data = { labels: props.rotulos, datasets: [serie(props.semLetras ? props.nomeA : `A · ${props.nomeA}`, props.a, COR.cinza), serie(props.semLetras ? props.nomeB : `B · ${props.nomeB}`, props.b, COR.teal700)] };
  return (
    <div className={s.grafico}>
      {props.barras ? <Bar options={op as unknown as ChartOptions<'bar'>} data={data as never} /> : <Line options={op} data={data} />}
    </div>
  );
}