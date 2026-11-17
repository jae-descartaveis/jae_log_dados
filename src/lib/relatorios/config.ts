import { normalizarFiltros, type Filtros } from '@/lib/dados/filtros';

/** Tudo o que define um relatório. Vai codificado na URL (?cfg=) e, no futuro, em modelos salvos. */
export interface ConfigRelatorio {
  filtros: Filtros;
  blocos: string[];
  /** Rotas com o detalhe completo (pop-up da rota) incluído no relatório. */
  rotasDetalhe: string[];
  titulo: string;
  observacao: string;
  orientacao: 'paisagem' | 'retrato';
  /** false = tabelas limitadas a LIMITE_LINHAS_PADRAO linhas. */
  tabelasCompletas: boolean;
}

export const LIMITE_LINHAS_PADRAO = 50;

function paraBase64Url(texto: string) {
  const bytes = new TextEncoder().encode(texto);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function deBase64Url(b64: string) {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export const codificarConfig = (c: ConfigRelatorio) => paraBase64Url(JSON.stringify(c));

/** Decodifica e valida; valores inválidos voltam ao padrão. */
export function decodificarConfig(cfg: string | null | undefined): ConfigRelatorio | null {
  if (!cfg) return null;
  try {
    const o = JSON.parse(deBase64Url(cfg)) as Partial<ConfigRelatorio>;
    return {
      filtros: normalizarFiltros((o.filtros ?? {}) as Record<string, unknown>),
      blocos: Array.isArray(o.blocos) ? o.blocos.filter((b) => typeof b === 'string').slice(0, 50) : [],
      rotasDetalhe: Array.isArray(o.rotasDetalhe) ? o.rotasDetalhe.filter((b) => typeof b === 'string').slice(0, 100) : [],
      titulo: String(o.titulo ?? '').slice(0, 120),
      observacao: String(o.observacao ?? '').slice(0, 1000),
      orientacao: o.orientacao === 'retrato' ? 'retrato' : 'paisagem',
      tabelasCompletas: !!o.tabelasCompletas,
    };
  } catch {
    return null;
  }
}
