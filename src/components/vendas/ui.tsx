'use client';

import { BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, LineController, LineElement, PointElement, Tooltip, type ChartDataset, type ChartOptions, type Plugin } from 'chart.js';
import type { ReactNode } from 'react';
import { Bar } from 'react-chartjs-2';
import d from '@/components/monitoramento/dashboard/dashboard.module.css';
import { COR } from '@/lib/ui/cores';
import { corAtingimento, fmtN, fmtP, NOME_RECORTE, type Recorte } from '@/lib/vendas/regras';
import s from './vendas.module.css';

ChartJS.register(CategoryScale, LinearScale, BarElement, LineController, LineElement, PointElement, Tooltip, Legend);
// Gráficos na fonte e no tamanho da interface (DESIGN.md §4 e §6: 11px), com o nome da fonte que o next/font gerou.
if (typeof window !== 'undefined') {
  ChartJS.defaults.font.family = getComputedStyle(document.body).fontFamily || ChartJS.defaults.font.family;
  ChartJS.defaults.font.size = 11;
  ChartJS.defaults.color = COR.textoSec;
}

/** Cores das séries do Vendas (DESIGN.md §2.5): Padrão e Papel; clientes atendidos, novos e recuperados. */
export const COR_VENDAS = { S: COR.teal700, P: COR.lima, atendidos: COR.cinza, novos: COR.teal700, recuperados: COR.teal900 };

/**
 * Termômetro de atingimento (p = fração; null = sem meta). Barra até o % atingido, na cor de vermelho a verde, e o valor
 * à direita em coluna fixa (14/12/2026: o número saiu de cima da barra, onde precisava de brilho para ser lido, e os
 * valores de uma coluna ficam alinhados). `grande`: só a barra, para o quadro que já mostra o valor em destaque.
 */
export function Termometro({ p, rotulo, grande, escala }: { p: number | null; rotulo?: string; grande?: boolean; escala?: boolean }) {
  const q = p == null ? 0 : Math.max(0, Math.min(1, p));
  return (
    <>
      <div className={`${s.termo} ${grande ? s.termoGrande : ''}`} data-off={p == null || undefined}>
        <span className={s.trilho}>{p != null && <i style={{ width: `${q * 100}%`, background: corAtingimento(q) }} />}</span>
        {!grande && <em>{rotulo ?? (p == null ? 'sem meta' : fmtP(p))}</em>}
      </div>
      {escala && (
        <div className={s.escala}>
          <span>0%</span>
          <span>50%</span>
          <span>100%</span>
        </div>
      )}
    </>
  );
}

export function Kpi({ rotulo, valor, sub, cor, children }: { rotulo: string; valor?: ReactNode; sub?: ReactNode; cor?: string; children?: ReactNode }) {
  return (
    <div className={s.kpi} style={cor ? ({ '--kc': cor } as React.CSSProperties) : undefined}>
      <div className={s.kpiRotulo}>{rotulo}</div>
      {valor !== undefined && <div className={s.kpiValor}>{valor}</div>}
      {sub && <div className={s.kpiSub}>{sub}</div>}
      {children}
    </div>
  );
}

/** Faixa de quadros em grade fixa de `colunas` colunas (todas da mesma largura; a linha de baixo alinha com a de cima). */
export function Kpis({ colunas, children }: { colunas: number; children: ReactNode }) {
  return (
    <div className={s.kpis} style={{ '--n': colunas } as React.CSSProperties}>
      {children}
    </div>
  );
}

/** Título de seção com um controle opcional à direita (ex.: Total / Papel / Padrão), na mesma linha. */
export function Secao({ children, acoes }: { children: ReactNode; acoes?: ReactNode }) {
  return (
    <div className={s.secao}>
      <span>{children}</span>
      {acoes}
    </div>
  );
}

/** Seletor Total / Papel / Padrão. */
export function SeletorRecorte({ valor, onChange, rotulos = NOME_RECORTE }: { valor: Recorte; onChange: (r: Recorte) => void; rotulos?: Record<Recorte, string> }) {
  return (
    <div className={d.segmentado} role="group">
      {(['T', 'P', 'S'] as Recorte[]).map((k) => (
        <button key={k} type="button" aria-pressed={valor === k} onClick={() => onChange(k)}>
          {rotulos[k]}
        </button>
      ))}
    </div>
  );
}

export function Painel({ titulo, sub, children, acoes }: { titulo: string; sub?: string; children: ReactNode; acoes?: ReactNode }) {
  return (
    <section className={d.painel}>
      <div className={d.painelCab}>
        <div>
          <strong>{titulo}</strong>
          {sub && <div className={d.painelSub}>{sub}</div>}
        </div>
        {acoes}
      </div>
      {children}
    </section>
  );
}

const dinheiroCurto = (v: number) => (Math.abs(v) >= 1e6 ? 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi' : Math.abs(v) >= 1e3 ? 'R$ ' + fmtN(v / 1e3) + ' mil' : 'R$ ' + fmtN(v));

/** Cor do texto escrito sobre uma barra: branco nas cores escuras, texto escuro nas claras e nas esmaecidas. */
function corSobre(cor: string) {
  const h = cor.replace('#', '');
  if (h.length === 8 && h.slice(6) !== 'ff') return COR.texto;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  if ([r, g, b].some((x) => Number.isNaN(x))) return COR.texto;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? COR.texto : COR.superficie;
}

export interface Serie {
  rotulo: string;
  valores: (number | null)[];
  cor: string;
}

/**
 * Barras horizontais (empilhadas ou lado a lado). `marcas` desenha linhas tracejadas verticais (metas de markup).
 * Clique numa barra chama onClique com o rótulo; a barra escolhida fica forte e as outras esmaecidas.
 */
export function Barras({
  rotulos,
  series,
  empilhado,
  formato = 'dinheiro',
  atual,
  onClique,
  marcas = [],
  pontos,
}: {
  rotulos: string[];
  series: Serie[];
  empilhado?: boolean;
  formato?: 'dinheiro' | 'pct' | 'num';
  atual?: string | null;
  onClique?: (rotulo: string) => void;
  marcas?: { valor: number; cor: string; texto: string }[];
  /** Série desenhada como traço sobre as barras (ex.: markup total). */
  pontos?: Serie;
}) {
  const fmt = (v: number) => (formato === 'dinheiro' ? dinheiroCurto(v) : formato === 'pct' ? fmtP(v / 100) : fmtN(v));
  const apaga = (cor: string, i: number) => (!atual || rotulos[i] === atual ? cor : cor + '55');
  const plugMarcas: Plugin<'bar'> = {
    id: 'marcas',
    afterDatasetsDraw(c) {
      const a = c.chartArea;
      const g = c.ctx;
      for (const m of marcas) {
        const x = c.scales.x.getPixelForValue(m.valor);
        g.save();
        g.strokeStyle = m.cor;
        g.setLineDash([5, 4]);
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x, a.top);
        g.lineTo(x, a.bottom);
        g.stroke();
        g.fillStyle = m.cor;
        g.font = '600 10px "Source Sans 3", sans-serif';
        g.textAlign = 'center';
        g.fillText(m.texto, x, a.top - 4);
        g.restore();
      }
    },
  };
  // Valor escrito em cada barra (16/12/2026, pedido da equipe: ler o gráfico sem passar o mouse). Barra solta ou lado
  // a lado: o número na ponta, por fora (por dentro, em contraste, se não couber). Empilhada: cada parte por dentro,
  // quando cabe, e o total na ponta da pilha.
  const plugValores: Plugin<'bar'> = {
    id: 'valores',
    afterDatasetsDraw(c) {
      const g = c.ctx;
      const a = c.chartArea;
      const fam = ChartJS.defaults.font.family;
      g.save();
      g.textBaseline = 'middle';
      const escrever = (txt: string, x: number, y: number, alinhar: CanvasTextAlign, cor: string, peso = 600) => {
        g.font = `${peso} 10px ${fam}`;
        g.textAlign = alinhar;
        g.fillStyle = cor;
        g.fillText(txt, x, y);
      };
      const totais = new Map<number, { soma: number; y: number }>();
      c.data.datasets.forEach((ds, di) => {
        const meta = c.getDatasetMeta(di);
        if (meta.type !== 'bar' || meta.hidden) return;
        meta.data.forEach((el, i) => {
          const v = ds.data[i] as number | null;
          if (v == null || !Number.isFinite(v)) return;
          const { x, y, base } = el.getProps(['x', 'y', 'base'], true) as unknown as { x: number; y: number; base: number };
          const txt = fmt(v);
          g.font = `600 10px ${fam}`;
          const tw = g.measureText(txt).width;
          const larg = Math.abs(x - base);
          const bg = Array.isArray(ds.backgroundColor) ? String(ds.backgroundColor[i]) : String(ds.backgroundColor);
          const dentro = corSobre(bg);
          if (empilhado) {
            const t = totais.get(i) ?? { soma: 0, y };
            t.soma += v;
            totais.set(i, t);
            if (v && tw + 8 <= larg) escrever(txt, (x + base) / 2, y, 'center', dentro);
            return;
          }
          if (v >= 0) {
            if (x + 4 + tw <= a.right + 52) escrever(txt, x + 4, y, 'left', COR.texto);
            else escrever(txt, x - 4, y, 'right', dentro);
          } else escrever(txt, x - 4, y, 'right', COR.texto);
        });
      });
      if (empilhado && series.length > 1)
        for (const { soma, y } of totais.values()) {
          const x = c.scales.x.getPixelForValue(soma);
          escrever(fmt(soma), soma >= 0 ? x + 4 : x - 4, y, soma >= 0 ? 'left' : 'right', COR.texto, 700);
        }
      g.restore();
    },
  };
  const opcoes: ChartOptions<'bar'> = {
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    layout: { padding: { top: marcas.length ? 14 : 0, right: 56 } },
    plugins: {
      legend: { position: 'top', align: 'start', display: series.length + (pontos ? 1 : 0) > 1, labels: { boxWidth: 12, boxHeight: 12 } },
      tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${c.raw == null ? '—' : fmt(Number(c.raw))}` } },
    },
    scales: {
      x: { stacked: empilhado, ticks: { callback: (v) => fmt(Number(v)) }, ...(formato === 'pct' ? { min: 0, suggestedMax: 80 } : {}) },
      y: { stacked: empilhado, grid: { display: false } },
    },
    onClick: (_e, els) => {
      if (onClique && els.length) onClique(rotulos[els[0].index]);
    },
  };
  return (
    <div className={s.grafico} style={{ height: Math.max(200, rotulos.length * 26 + 70) }}>
      <Bar
        options={opcoes}
        plugins={[plugMarcas, plugValores]}
        data={{
          labels: rotulos,
          datasets: [
            ...series.map((x) => ({ label: x.rotulo, data: x.valores, backgroundColor: rotulos.map((_, i) => apaga(x.cor, i)), borderRadius: 0, maxBarThickness: 22, order: 3 })),
            ...(pontos
              ? [
                  {
                    label: pontos.rotulo,
                    data: pontos.valores,
                    type: 'line',
                    showLine: false,
                    pointStyle: 'line',
                    pointRadius: 9,
                    borderWidth: 3,
                    borderColor: pontos.cor,
                    backgroundColor: pontos.cor,
                    order: 1,
                  } as unknown as ChartDataset<'bar', (number | null)[]>,
                ]
              : []),
          ],
        }}
      />
    </div>
  );
}
