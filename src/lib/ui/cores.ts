/**
 * Espelho JS dos tokens de globals.css, para bibliotecas que não leem CSS (Chart.js, ExcelJS).
 * Manter sincronizado com DESIGN.md §2.
 */
export const COR = {
  teal: '#18BDAA',
  lima: '#ACD72F',
  cinza: '#8C8B88',
  teal700: '#0B7366',
  teal900: '#0A3D37',
  superficie: '#FFFFFF',
  borda: '#E2E0D9',
  texto: '#1E2422',
  textoSec: '#5C5B57',
  verde: '#3F7A12',
  amarelo: '#9A6200',
  vermelho: '#B42318',
} as const;

/** Ordem das séries categóricas (DESIGN.md §2.5). */
export const SERIES = [COR.teal700, COR.teal, COR.lima, COR.cinza, COR.teal900];
