import { caixaDoPredio, LAYOUTS, linhasDaRua, type Area } from '@/lib/estoque/layouts';
import type { Galpao } from '@/lib/estoque/picking';
import e from './estoque.module.css';

/** Texto em pé (letra embaixo de letra), como no desenho do galpão. */
const emPe = { writingMode: 'vertical-rl', textOrientation: 'upright' } as const;

function NomeArea({ a }: { a: Area }) {
  if (!a.nome) return null;
  const vertical = a.h > a.w * 1.5;
  const linhas = a.nome.split('\n');
  const x = a.x + a.w / 2;
  const y = (a.nomeY ?? a.y + a.h / 2) - ((linhas.length - 1) * 10) / 2;
  return (
    <text x={x} y={y} className={e.mapaTexto} textAnchor="middle" dominantBaseline="central" style={vertical ? emPe : undefined}>
      {linhas.map((t, i) => (
        <tspan key={i} x={x} dy={i ? 10 : 0}>
          {t}
        </tspan>
      ))}
    </text>
  );
}

/**
 * Desenho de um galpão (07/12/2026), a partir de lib/estoque/layouts.ts. Com `destaque`, pinta a rua e a caixa do
 * prédio do endereço. Sem destaque, é o desenho simples (usado na escolha do galpão).
 */
export function MapaGalpao({ galpao, destaque, titulo }: { galpao: Galpao; destaque?: { rua: number; predio: number } | null; titulo?: string }) {
  const l = LAYOUTS[galpao];
  const caixa = destaque ? caixaDoPredio(l, destaque.rua, destaque.predio) : null;
  return (
    <svg className={e.mapa} viewBox={`0 0 ${l.largura} ${l.altura}`} role="img" aria-label={titulo ?? `Layout do GP ${galpao}`}>
      {l.areas.map((a, i) => (
        <g key={`a${i}`}>
          {a.pontos ? <polygon points={a.pontos} className={e.mapaArea} /> : <rect x={a.x} y={a.y} width={a.w} height={a.h} className={e.mapaArea} />}
          {a.linhas &&
            Array.from({ length: a.linhas - 1 }, (_, k) => (
              <line key={k} x1={a.x} x2={a.x + a.w} y1={a.y + ((k + 1) * a.h) / a.linhas!} y2={a.y + ((k + 1) * a.h) / a.linhas!} className={e.mapaDivisa} />
            ))}
          <NomeArea a={a} />
        </g>
      ))}
      {l.corredores.map((c) => {
        const ativo = destaque?.rua === c.rua;
        return (
          <g key={`c${c.rua}`}>
            {ativo && <rect x={c.x} y={c.y} width={c.w} height={c.h} className={e.mapaCorredorAtivo} />}
            <text x={c.x + c.w / 2} y={c.y + c.h / 2} className={e.mapaRua} data-ativo={ativo} textAnchor="middle" dominantBaseline="central" style={emPe}>
              RUA {c.rua}
            </text>
          </g>
        );
      })}
      {l.lados.map((r, i) => {
        const n = linhasDaRua(l, r.rua);
        return (
          <g key={`l${i}`}>
            <rect x={r.x} y={r.y} width={r.w} height={r.h} className={e.mapaEstante} />
            {Array.from({ length: n - 1 }, (_, k) => (
              <line key={k} x1={r.x} x2={r.x + r.w} y1={r.y + ((k + 1) * r.h) / n} y2={r.y + ((k + 1) * r.h) / n} className={e.mapaDivisa} />
            ))}
          </g>
        );
      })}
      {caixa && <rect x={caixa.x} y={caixa.y} width={caixa.w} height={caixa.h} className={e.mapaAlvo} />}
    </svg>
  );
}
