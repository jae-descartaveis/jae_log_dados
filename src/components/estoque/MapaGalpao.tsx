import { ALTURA_AREA, ALTURA_ESTANTE, caixaDoPredio, LAYOUTS, linhasDaRua, type Retangulo } from '@/lib/estoque/layouts';
import type { Galpao } from '@/lib/estoque/picking';
import e from './estoque.module.css';

/*
 * Projeção do desenho 3D (07/12/2026): a planta do galpão gira 30° e é vista de cima, inclinada (achatamento 0,58), com
 * as estantes levantadas. Quem está mais embaixo e à direita na planta fica mais perto de quem olha.
 */
const GIRO = Math.PI / 6;
const COS = Math.cos(GIRO);
const SEN = Math.sin(GIRO);
const ACHATA = 0.58;
const ESPESSURA_PISO = 8;
const MARGEM_PISO = 10;
/** Faixa de piso a mais na frente do galpão, onde a logo da JAE fica pintada (aba Galpões, 08/12/2026). */
const FAIXA_LOGO = 110;
const LOGO = { arquivo: '/marca/logo-provisoria.png', largura: 273, altura: 195 };

type Ponto = [number, number];
const proj = (x: number, y: number, z = 0): Ponto => [x * COS - y * SEN, (x * SEN + y * COS) * ACHATA - z];
const pts = (l: Ponto[]) => l.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ');
/** Profundidade: maior = mais perto. Usada para desenhar de trás para a frente. */
const profundidade = (r: Retangulo) => (r.x + r.w / 2) * SEN + (r.y + r.h / 2) * COS;

type Tipo = 'estante' | 'area' | 'alvo';
type Caixa3d = Retangulo & { z: number; alt: number; tipo: Tipo; linhas?: number; nome?: string };

/** Uma caixa em 3D: tampa, frente (lado de baixo da planta) e lado direito, que são as faces viradas para quem olha. */
function Prisma({ c }: { c: Caixa3d }) {
  const { x, y, w, h } = c;
  const z0 = c.z;
  const z1 = c.z + c.alt;
  const tampa = [proj(x, y, z1), proj(x + w, y, z1), proj(x + w, y + h, z1), proj(x, y + h, z1)];
  const frente = [proj(x, y + h, z0), proj(x + w, y + h, z0), proj(x + w, y + h, z1), proj(x, y + h, z1)];
  const lado = [proj(x + w, y, z0), proj(x + w, y + h, z0), proj(x + w, y + h, z1), proj(x + w, y, z1)];
  const cls = c.tipo === 'alvo' ? e.mapaAlvo : c.tipo === 'estante' ? e.mapaEstante : e.mapaArea;
  return (
    <g className={cls}>
      <polygon points={pts(frente)} className={e.mapaFrente} />
      <polygon points={pts(lado)} className={e.mapaLado} />
      <polygon points={pts(tampa)} className={e.mapaTampa} />
      {c.linhas &&
        c.linhas > 1 &&
        Array.from({ length: c.linhas - 1 }, (_, k) => {
          const yy = y + ((k + 1) * h) / c.linhas!;
          const [a, b] = [proj(x, yy, z1), proj(x + w, yy, z1)];
          return <line key={k} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className={e.mapaDivisa} />;
        })}
    </g>
  );
}

function Rotulo({ x, y, z, texto, classe }: { x: number; y: number; z: number; texto: string; classe: string }) {
  const linhas = texto.split('\n');
  const [px, py] = proj(x, y, z);
  return (
    <text x={px} y={py - ((linhas.length - 1) * 9) / 2} className={classe} textAnchor="middle" dominantBaseline="central">
      {linhas.map((t, i) => (
        <tspan key={i} x={px} dy={i ? 9 : 0}>
          {t}
        </tspan>
      ))}
    </text>
  );
}

/**
 * Desenho 3D de um galpão (07/12/2026), a partir de lib/estoque/layouts.ts: piso, estantes levantadas (com as caixas dos
 * prédios na tampa) e áreas. Com `destaque`, pinta o corredor da rua e levanta a caixa do prédio do endereço em teal.
 */
export function MapaGalpao({
  galpao,
  destaque,
  titulo,
  logo = false,
}: {
  galpao: Galpao;
  destaque?: { rua: number; predio: number } | null;
  titulo?: string;
  /** Pinta a logo da JAE no piso, numa faixa na frente do galpão. */
  logo?: boolean;
}) {
  const l = LAYOUTS[galpao];
  const alvo = destaque ? caixaDoPredio(l, destaque.rua, destaque.predio) : null;

  const caixas: Caixa3d[] = [
    ...l.areas.map((a): Caixa3d => ({ ...a, z: 0, alt: a.alt ?? ALTURA_AREA, tipo: a.linhas ? 'estante' : 'area' })),
    ...l.lados.map((r): Caixa3d => ({ ...r, z: 0, alt: ALTURA_ESTANTE, tipo: 'estante', linhas: linhasDaRua(l, r.rua) })),
  ].sort((a, b) => profundidade(a) - profundidade(b));

  // Piso: o retângulo do galpão com margem, com espessura na frente e à direita.
  const p0 = { x: -MARGEM_PISO, y: -MARGEM_PISO, w: l.largura + 2 * MARGEM_PISO, h: l.altura + 2 * MARGEM_PISO + (logo ? FAIXA_LOGO : 0) };
  // Logo no piso: a imagem recebe a mesma projeção do chão (matriz do giro + achatamento), como se estivesse pintada.
  const logoH = FAIXA_LOGO - 20;
  const logoW = (logoH * LOGO.largura) / LOGO.altura;
  const piso: Caixa3d = { ...p0, z: -ESPESSURA_PISO, alt: ESPESSURA_PISO, tipo: 'area' };

  // Enquadramento: os cantos do piso (embaixo) e o topo das estantes (com folga para o alvo).
  const cantos: Ponto[] = [];
  for (const [cx, cy] of [
    [p0.x, p0.y],
    [p0.x + p0.w, p0.y],
    [p0.x, p0.y + p0.h],
    [p0.x + p0.w, p0.y + p0.h],
  ])
    cantos.push(proj(cx, cy, -ESPESSURA_PISO), proj(cx, cy, ALTURA_ESTANTE + 12));
  const xs = cantos.map((c) => c[0]);
  const ys = cantos.map((c) => c[1]);
  const vb = [Math.min(...xs) - 4, Math.min(...ys) - 4, Math.max(...xs) - Math.min(...xs) + 8, Math.max(...ys) - Math.min(...ys) + 8];

  return (
    <svg className={e.mapa} viewBox={vb.map((n) => n.toFixed(1)).join(' ')} preserveAspectRatio="xMidYMid meet" role="img" aria-label={titulo ?? `Layout do GP ${galpao}`}>
      <g className={e.mapaPiso}>
        <Prisma c={piso} />
      </g>
      {logo && (
        <g transform={`matrix(${COS} ${SEN * ACHATA} ${-SEN} ${COS * ACHATA} 0 0)`}>
          <image href={LOGO.arquivo} x={l.largura - logoW - 10} y={l.altura + MARGEM_PISO + 10} width={logoW} height={logoH} preserveAspectRatio="xMidYMid meet" />
        </g>
      )}
      {l.corredores
        .filter((c) => c.rua === destaque?.rua)
        .map((c) => (
          <polygon
            key={`c${c.rua}`}
            className={e.mapaCorredorAtivo}
            points={pts([proj(c.x, c.y), proj(c.x + c.w, c.y), proj(c.x + c.w, c.y + c.h), proj(c.x, c.y + c.h)])}
          />
        ))}
      {caixas.map((c, i) => (
        <Prisma key={i} c={c} />
      ))}
      {alvo && <Prisma c={{ ...alvo, z: 0, alt: ALTURA_ESTANTE + 10, tipo: 'alvo' }} />}
      {l.areas
        .filter((a) => a.nome)
        .map((a, i) => (
          <Rotulo key={`n${i}`} x={a.x + a.w / 2} y={a.y + a.h / 2} z={a.alt ?? ALTURA_AREA} texto={a.nome!} classe={e.mapaTexto} />
        ))}
      {l.corredores.map((c) => (
        <Rotulo
          key={`r${c.rua}`}
          x={c.x + c.w / 2}
          y={c.y + c.h / 2}
          z={0}
          texto={`RUA ${c.rua}`}
          classe={c.rua === destaque?.rua ? `${e.mapaRua} ${e.mapaRuaAtiva}` : e.mapaRua}
        />
      ))}
    </svg>
  );
}
