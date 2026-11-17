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
import { SEMAFORO } from '@/lib/regras/config';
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
 * Os pontos são coloridos pelo semáforo quando o gráfico é de eficiência.
 */
export function GraficoLinhaDias(props: {
  rotulos: string[];
  valores: (number | null)[];
  tipo: 'eficiencia' | 'numero';
  rotulo: string;
  detalhe?: (i: number) => string;
}) {
  const pct = props.tipo === 'eficiencia';
  const dados = props.valores.map((v) => (v === null ? null : pct ? +(v * 100).toFixed(2) : v));
  const op = opcoes(pct, true) as ChartOptions<'line'>;
  op.spanGaps = true;
  if (!pct) op.scales = { ...op.scales, y: { ...op.scales!.y, beginAtZero: false, ticks: { precision: 0 } } } as ChartOptions<'line'>['scales'];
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
      borderColor: COR.verde,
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
