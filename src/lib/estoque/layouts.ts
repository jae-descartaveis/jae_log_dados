/**
 * Layout dos galpões (07/12/2026), redesenhado dos desenhos "LAYOUT GALPÃO 85 / 101 / 661 JAE" enviados pelo setor.
 * As coordenadas são as do desenho (pixels da imagem). Cada estante de picking é dividida em lados de rua: o lado
 * par fica à esquerda do corredor e o ímpar à direita (confirmado pelo setor em 08/12/2026), e o prédio 1 fica em cima
 * (a confirmar; para inverter, mude PREDIO_1_EM_CIMA). Um prédio ocupa uma caixa: prédios 1 e 2 na primeira linha,
 * 3 e 4 na segunda, e assim por diante.
 *
 * Ruas que não estão no desenho (GP 85: 05, 06, 08, 09, 10; GP 101: 55, 56, 57; GP 661: todas) aparecem como
 * "fora do desenho" até o setor dizer onde ficam.
 */
import type { Galpao } from './picking';

export const IMPAR_A_ESQUERDA = false;
export const PREDIO_1_EM_CIMA = true;

export type Retangulo = { x: number; y: number; w: number; h: number };
/** Metade de uma estante: um lado de uma rua. */
export type LadoRua = Retangulo & { rua: number; lado: 'impar' | 'par' };
/** Corredor da rua, onde vai o nome. */
export type Corredor = Retangulo & { rua: number };
/**
 * Área sem picking (recebimento, escritório...) ou bloco ainda sem rua. linhas > 0 desenha as caixas; alt é a altura
 * no desenho 3D (padrão: parede baixa); uma quebra de linha no nome vira duas linhas.
 */
export type Area = Retangulo & { nome?: string; linhas?: number; alt?: number };

/** Alturas no desenho 3D (mesma unidade das coordenadas). */
export const ALTURA_ESTANTE = 22;
export const ALTURA_AREA = 6;
export const ALTURA_BLOCO = 14;

export type LayoutGalpao = {
  galpao: Galpao;
  largura: number;
  altura: number;
  lados: LadoRua[];
  corredores: Corredor[];
  areas: Area[];
  /** Maior prédio de cada rua (endereços do WMS em 07/12/2026), para dividir a estante em linhas. */
  predios: Record<number, number>;
};

/** Divide uma estante de x..x+w em duas metades: a da rua da esquerda (lado par) e a da rua da direita (lado ímpar). */
function estanteDupla(x: number, y: number, w: number, h: number, ruaEsq: number, ruaDir: number): LadoRua[] {
  const m = w / 2;
  return [
    { x, y, w: m, h, rua: ruaEsq, lado: IMPAR_A_ESQUERDA ? 'par' : 'impar' },
    { x: x + m, y, w: m, h, rua: ruaDir, lado: IMPAR_A_ESQUERDA ? 'impar' : 'par' },
  ];
}
const ladoEsq = (r: Retangulo, rua: number): LadoRua => ({ ...r, rua, lado: IMPAR_A_ESQUERDA ? 'impar' : 'par' });
const ladoDir = (r: Retangulo, rua: number): LadoRua => ({ ...r, rua, lado: IMPAR_A_ESQUERDA ? 'par' : 'impar' });

const GP85: LayoutGalpao = {
  galpao: 85,
  largura: 500,
  altura: 370,
  lados: [
    ladoEsq({ x: 22, y: 70, w: 38, h: 290 }, 4),
    ...estanteDupla(97, 60, 75, 262, 4, 3),
    ...estanteDupla(212, 82, 75, 243, 3, 2),
    ...estanteDupla(326, 60, 75, 265, 2, 1),
    ladoDir({ x: 440, y: 60, w: 38, h: 265 }, 1),
  ],
  corredores: [
    { rua: 4, x: 60, y: 60, w: 37, h: 300 },
    { rua: 3, x: 172, y: 60, w: 40, h: 287 },
    { rua: 2, x: 287, y: 60, w: 39, h: 265 },
    { rua: 1, x: 401, y: 60, w: 39, h: 265 },
  ],
  areas: [
    { nome: 'ESTOQUE\nCONFINADO', x: 22, y: 38, w: 75, h: 22 },
    // Papelaria confinada é um L no desenho: dois blocos.
    { nome: 'PAPELARIA CONFINADA', x: 212, y: 38, w: 190, h: 20 },
    { x: 212, y: 58, w: 76, h: 24 },
    { nome: 'TÚNEL', x: 97, y: 322, w: 75, h: 25 },
  ],
  predios: { 1: 26, 2: 28, 3: 28, 4: 28 },
};

const GP101: LayoutGalpao = {
  galpao: 101,
  largura: 500,
  altura: 530,
  lados: [
    ladoEsq({ x: 22, y: 35, w: 38, h: 425 }, 54),
    ...estanteDupla(97, 35, 75, 295, 54, 52),
    ...estanteDupla(250, 35, 75, 207, 52, 51),
    ...estanteDupla(362, 35, 38, 207, 51, 50),
    ladoDir({ x: 438, y: 45, w: 39, h: 209 }, 50),
    ladoEsq({ x: 97, y: 355, w: 38, h: 130 }, 53),
    ladoDir({ x: 172, y: 368, w: 38, h: 129 }, 53),
  ],
  corredores: [
    { rua: 54, x: 60, y: 35, w: 37, h: 425 },
    { rua: 52, x: 172, y: 35, w: 78, h: 245 },
    { rua: 51, x: 325, y: 35, w: 37, h: 207 },
    { rua: 50, x: 400, y: 35, w: 38, h: 219 },
    { rua: 53, x: 135, y: 355, w: 37, h: 142 },
  ],
  areas: [
    { nome: 'RECEBIMENTO', x: 210, y: 292, w: 115, h: 205 },
    { nome: 'ESCRITÓRIO', x: 325, y: 292, w: 152, h: 205 },
    { nome: 'BLOCADO VASSOURAS', x: 22, y: 498, w: 113, h: 25 },
  ],
  predios: { 50: 17, 51: 18, 52: 36, 53: 35, 54: 37 },
};

// GP 661: o desenho não tem o nome das ruas (20 a 26 no WMS). Os blocos ficam sem rua até o setor dizer qual é qual.
const GP661: LayoutGalpao = {
  galpao: 661,
  largura: 800,
  altura: 330,
  lados: [],
  corredores: [],
  areas: [
    { x: 20, y: 52, w: 455, h: 26, alt: ALTURA_BLOCO },
    { x: 475, y: 52, w: 38, h: 116, linhas: 9, alt: ALTURA_ESTANTE },
    { x: 513, y: 52, w: 265, h: 103, alt: ALTURA_BLOCO },
    { x: 20, y: 104, w: 150, h: 26, alt: ALTURA_BLOCO },
    { x: 20, y: 130, w: 113, h: 182, alt: ALTURA_BLOCO },
    { x: 133, y: 130, w: 37, h: 182, alt: ALTURA_BLOCO },
    { x: 210, y: 104, w: 265, h: 26, alt: ALTURA_BLOCO },
    { x: 210, y: 130, w: 265, h: 65, alt: ALTURA_BLOCO },
    { x: 210, y: 247, w: 265, h: 65, alt: ALTURA_BLOCO },
    { x: 513, y: 247, w: 265, h: 25, alt: ALTURA_BLOCO },
  ],
  predios: {},
};

export const LAYOUTS: Record<Galpao, LayoutGalpao> = { 85: GP85, 101: GP101, 661: GP661 };

/** Linha (0 = primeira) do prédio na estante: prédios 1 e 2 na linha 0, 3 e 4 na linha 1... */
export const linhaDoPredio = (predio: number) => Math.ceil(predio / 2) - 1;
export const linhasDaRua = (l: LayoutGalpao, rua: number) => Math.max(1, Math.ceil((l.predios[rua] ?? 1) / 2));

/** A caixa do prédio no desenho, ou null se a rua não está desenhada (ou o prédio passa do tamanho da estante). */
export function caixaDoPredio(l: LayoutGalpao, rua: number, predio: number): Retangulo | null {
  const lado = predio % 2 === 1 ? 'impar' : 'par';
  const r = l.lados.find((x) => x.rua === rua && x.lado === lado);
  if (!r) return null;
  const n = linhasDaRua(l, rua);
  const i = linhaDoPredio(predio);
  if (i < 0 || i >= n) return null;
  const h = r.h / n;
  return { x: r.x, y: PREDIO_1_EM_CIMA ? r.y + i * h : r.y + r.h - (i + 1) * h, w: r.w, h };
}

/** Ruas que têm desenho no galpão. */
export const ruasDesenhadas = (l: LayoutGalpao) => new Set(l.corredores.map((c) => c.rua));
