import { fmtEnderecoCompleto, type PosicaoPicking } from './picking';

/**
 * Etiqueta de recebimento (08/12/2026): cópia da aba ETIQUETA ARMAZENAGEM da planilha "GP 85 Armazenagem &
 * Endereçamento" (título "ETIQUETA DE RECEBIMENTO"). Medidas tiradas do próprio arquivo: larguras das colunas E, F e G,
 * alturas das linhas 1 a 12, fontes, bordas, cores e as caixas (formas) de ALTURA, LASTRO, PONTA, FRAÇÃO e LOTE, em
 * pontos. A impressão é a da planilha: A4 paisagem, escala 62%, margens esquerda 2,1 cm e superior 1,9 cm.
 *
 * Da linha do Picking: descrição, código e endereço. Do pop-up: altura, lastro, ponta, fração, chegada, validade,
 * conferente e armazenista. QUANTIDADE é a fórmula da planilha: LASTRO × ALTURA + PONTA (célula G10 = J11*J10+J8).
 * LOTE fica em branco, como na planilha.
 */

export interface CamposEtiqueta {
  altura: string;
  lastro: string;
  ponta: string;
  fracao: string;
  chegada: string; // AAAA-MM-DD
  validade: string; // AAAA-MM-DD
  conferente: string;
  armazenista: string;
}

/** LASTRO × ALTURA + PONTA, como a célula G10 da planilha. Vazio enquanto altura ou lastro faltam. */
export function quantidadeEtiqueta(c: Pick<CamposEtiqueta, 'altura' | 'lastro' | 'ponta'>): string {
  const n = (v: string) => Number(v.replace(',', '.'));
  if (!c.altura.trim() || !c.lastro.trim()) return '';
  const q = n(c.lastro) * n(c.altura) + (c.ponta.trim() ? n(c.ponta) : 0);
  return Number.isFinite(q) ? String(Math.round(q * 1000) / 1000).replace('.', ',') : '';
}

const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Geometria da planilha, em pontos, a partir do canto da célula E1.
// Larguras medidas na impressão da planilha (o Excel imprime a coluna mais larga que a medida da tela).
const COL = { E: 157.5, F: 408.75, G: 476.25 };
const XF = COL.E;
const XG = COL.E + COL.F;
const LARGURA = COL.E + COL.F + COL.G;
const ALTURAS = [12.75, 12.75, 69, 103.9, 136.9, 93, 38.25, 91.5, 60, 61.5, 61.5, 60.75]; // linhas 1 a 12
const TOPO = ALTURAS.reduce<number[]>((a, h, i) => [...a, a[i] + h], [0]); // TOPO[i] = topo da linha i+1
const ALTURA_TOTAL = TOPO[12];

// Formas da planilha (caixas de cantos arredondados). Posição horizontal e largura medidas na impressão; posição
// vertical do drawing2.xml do arquivo (EMU / 12700 = pt).
const EMU = (v: number) => v / 12700;
const forma = (x: number, w: number, yEmu: number, h = 44) => ({ x, y: EMU(yEmu), w, h });
const FORMAS = {
  altura: forma(0, 162.5, 4284272),
  vAltura: forma(181.25, 116.25, 4281936),
  ponta: forma(305, 162.5, 4250485),
  vPonta: forma(476.25, 110, 4250485),
  lastro: forma(0, 162.5, 4894053),
  vLastro: forma(178.75, 116.25, 4894053),
  fracao: forma(301.25, 162.5, 4907172),
  vFracao: forma(472.5, 118.75, 4907172),
  lote: forma(600, 162.5, 4865300),
  vLote: forma(773.75, 117.5, 4859189),
  logo: { x: 4, y: EMU(133350), w: EMU(1619250), h: EMU(1000125) },
};

// O Excel desenha as letras cerca de 3% maiores que o navegador no mesmo tamanho (medido no print da planilha).
const FONTE = 1.03;
const MED = '1.5pt solid #000'; // borda "medium" do Excel
const FINA = '0.75pt solid #000'; // borda "thin"

type Bordas = Partial<Record<'top' | 'right' | 'bottom' | 'left', string>>;
function celula(x: number, linha: number, w: number, linhas: number, estilo: string, b: Bordas, texto: string) {
  const y = TOPO[linha - 1];
  const h = TOPO[linha - 1 + linhas] - y;
  const bordas = (['top', 'right', 'bottom', 'left'] as const).map((k) => (b[k] ? `border-${k}:${b[k]};` : '')).join('');
  return `<div class="c" style="left:${x}pt;top:${y}pt;width:${w}pt;height:${h}pt;${bordas}${estilo}">${texto}</div>`;
}
function caixa(f: { x: number; y: number; w: number; h: number }, tamanho: number, texto: string) {
  return `<div class="f" style="left:${f.x}pt;top:${f.y}pt;width:${f.w}pt;height:${f.h}pt;font-size:${tamanho * FONTE}pt">${texto}</div>`;
}

/** O HTML da etiqueta (página A4 paisagem). `base` é a origem do site, para o logo. */
export function htmlEtiqueta(posicao: PosicaoPicking, c: CamposEtiqueta, base: string): string {
  const desc = esc(posicao.produto?.descricao ?? '');
  const codigo = esc(posicao.codigo ?? '');
  const arial = (pt: number, extra = '') => `font:bold ${pt * FONTE}pt Arial,Helvetica,sans-serif;${extra}`;
  const cinza = 'background:#C0C0C0;';
  const corpo = [
    `<img src="${esc(base)}/estoque/etiqueta-logo.png" alt="" style="position:absolute;left:${FORMAS.logo.x}pt;top:${FORMAS.logo.y}pt;width:${FORMAS.logo.w}pt;height:${FORMAS.logo.h}pt">`,
    celula(XF, 1, COL.F + COL.G, 3, `background:#BFBFBF;font:bold ${50 * FONTE}pt Calibri,Carlito,Arial,sans-serif;`, {}, 'ETIQUETA DE RECEBIMENTO'),
    celula(0, 4, LARGURA, 1, arial(48, 'white-space:normal;'), { top: MED, left: MED, right: MED }, desc),
    celula(0, 5, LARGURA, 1, arial(150), { top: MED, bottom: MED, left: MED, right: MED }, codigo),
    celula(0, 6, COL.E, 1, 'background:#D8D8D8;', { left: MED, right: FINA, bottom: MED }, ''),
    celula(XF, 6, COL.F, 1, 'background:#FFFF00;', { left: FINA, right: FINA, bottom: MED }, ''),
    celula(XG, 6, COL.G, 1, '', { right: MED, bottom: MED }, ''),
    celula(0, 7, LARGURA, 1, `background:#000;color:#fff;${arial(30)}`, { left: MED }, 'ENDEREÇO PICKING'),
    celula(0, 8, LARGURA, 1, arial(72), { top: MED, bottom: MED, left: MED, right: MED }, esc(fmtEnderecoCompleto(posicao))),
    celula(0, 9, COL.E, 1, cinza + arial(18), { left: MED, right: FINA, top: FINA, bottom: FINA }, 'CHEGADA'),
    celula(XF, 9, COL.F, 1, arial(48), { bottom: FINA }, dataBr(c.chegada)),
    celula(XG, 9, COL.G, 1, `background:#000;color:#fff;${arial(20)}`, { left: FINA, right: MED, bottom: FINA }, 'QUANTIDADE'),
    celula(0, 10, COL.E, 1, cinza + arial(22), { left: MED, right: FINA, top: FINA, bottom: FINA }, 'VALIDADE'),
    celula(XF, 10, COL.F, 1, arial(48), { left: MED, right: FINA, top: FINA }, dataBr(c.validade)),
    celula(0, 11, COL.E, 1, cinza + arial(18), { left: MED }, 'CONFERENTE'),
    celula(XF, 11, COL.F, 1, arial(36, 'white-space:normal;'), { top: FINA, bottom: FINA, left: FINA, right: FINA }, esc(c.conferente.toUpperCase())),
    celula(0, 12, COL.E, 1, cinza + arial(18), { left: FINA, top: FINA, bottom: FINA }, 'ARMAZENISTA'),
    celula(XF, 12, COL.F, 1, arial(36), { top: FINA, bottom: FINA, left: FINA, right: FINA }, esc(c.armazenista.toUpperCase())),
    celula(XG, 10, COL.G, 3, arial(160), { top: FINA, bottom: FINA }, esc(quantidadeEtiqueta(c))),
    caixa(FORMAS.altura, 32, 'ALTURA'),
    caixa(FORMAS.lastro, 32, 'LASTRO'),
    caixa(FORMAS.vAltura, 48, esc(c.altura)),
    caixa(FORMAS.vLastro, 48, esc(c.lastro)),
    caixa(FORMAS.ponta, 32, 'PONTA'),
    caixa(FORMAS.vPonta, 40, esc(c.ponta)),
    caixa(FORMAS.fracao, 32, 'FRAÇÃO'),
    caixa(FORMAS.vFracao, 40, esc(c.fracao)),
    caixa(FORMAS.lote, 32, 'LOTE'),
    caixa(FORMAS.vLote, 48, ''),
  ].join('');
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Etiqueta ${codigo}</title><style>
@page{size:A4 landscape;margin:0}
html,body{margin:0;padding:0;background:#fff}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.pagina{position:relative;width:297mm;height:210mm;overflow:hidden}
.etiqueta{position:absolute;left:59.53pt;top:53.86pt;width:${LARGURA}pt;height:${ALTURA_TOTAL}pt;transform:scale(.62);transform-origin:0 0}
.c{position:absolute;display:flex;align-items:center;justify-content:center;text-align:center;white-space:nowrap;overflow:hidden;line-height:1;color:#000}
.f{position:absolute;display:flex;align-items:center;justify-content:center;background:#fff;border:2pt solid #000;border-radius:7.1pt;font-family:Calibri,Carlito,Arial,sans-serif;font-weight:bold;line-height:1;padding:3.6pt 7.2pt;white-space:nowrap;color:#000}
</style></head><body><div class="pagina"><div class="etiqueta">${corpo}</div></div></body></html>`;
}
