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
 * Retornos empilhados (cancelamentos + reentregas) por dia/período.
 * Substitui "Pedidos × Realizadas": como a diferença entre os dois é sempre pequena,
 * mostrar o que NÃO foi entregue deixa a variação visível.
 */
export function GraficoRetornos(props: { rotulos: string[]; cancelamentos: number[]; reentregas: number[]; detalhe?: (i: number) => string }) {
  const op = opcoes(false, true) as ChartOptions<'bar'>;
  op.scales = {
    ...op.scales,
    x: { ...op.scales!.x, stacked: true },
    y: { ...op.scales!.y, stacked: true, beginAtZero: true, ticks: { precision: 0 } },
  } as ChartOptions<'bar'>['scales'];
  op.plugins!.tooltip = { ...op.plugins!.tooltip, callbacks: { footer: (itens) => (props.detalhe && itens[0] ? props.detalhe(itens[0].dataIndex) : '') } };
  return (
    <div className={s.grafico}>
      <Bar
        options={op}
        data={{
          labels: props.rotulos,
          datasets: [
            { label: 'Cancelamentos', data: props.cancelamentos, backgroundColor: COR.vermelho, borderRadius: 0, maxBarThickness: 36 },
            { label: 'Reentregas', data: props.reentregas, backgroundColor: COR.amarelo, borderRadius: 0, maxBarThickness: 36 },
          ],
        }}
      />
    </div>
  );
}

export function GraficoEficiencia({ rotulos, valores, detalhe }: { rotulos: string[]; valores: (number | null)[]; detalhe?: (i: number) => string }) {
  const pct = valores.map((v) => (v === null ? null : +(v * 100).toFixed(2)));
  const op = opcoes(true, true) as ChartOptions<'line'>;
  if (detalhe) op.plugins!.tooltip = { ...op.plugins!.tooltip, callbacks: { ...op.plugins!.tooltip!.callbacks, footer: (itens) => (itens[0] ? detalhe(itens[0].dataIndex) : '') } };
  return (
    <div className={s.grafico}>
      <Line
        options={op}
        data={{
          labels: rotulos,
          datasets: [
            { label: 'Eficiência', data: pct, borderColor: COR.teal700, backgroundColor: COR.teal700, borderWidth: 2, pointRadius: 3, pointStyle: 'rect', tension: 0 },
            { label: `Meta ${SEMAFORO.verde * 100}%`, data: rotulos.map(() => SEMAFORO.verde * 100), borderColor: COR.verde, borderWidth: 1, borderDash: [4, 4], pointRadius: 0 },
            { label: `Limite ${SEMAFORO.amarelo * 100}%`, data: rotulos.map(() => SEMAFORO.amarelo * 100), borderColor: COR.vermelho, borderWidth: 1, borderDash: [4, 4], pointRadius: 0 },
          ],
        }}
      />
    </div>
  );
}
