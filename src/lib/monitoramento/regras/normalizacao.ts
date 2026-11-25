/**
 * Limpeza dos textos digitados à mão na planilha.
 * Ver docs/monitoramento/REGRAS_DE_NEGOCIO.md §4.
 */

/** Maiúsculas, sem espaços duplicados/sobrando. Célula só com traço ("-", "—") conta como vazia. */
export function texto(v: unknown): string {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  return /^[-–—]+$/.test(t) ? '' : t;
}

/** Remove acentos — usado só para COMPARAR (chaves, deduplicação), nunca para exibir. */
export function chave(v: unknown): string {
  return texto(v).normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Exige ponto ou espaço depois do prefixo, para não cortar nomes como "AGNALDO".
// "ARG." é erro de digitação de "AGR." encontrado na planilha ENTREGAS (ex.: "ARG. VAGNER ROCHA").
const PREFIXOS = /^(AGR?|ARG|MOT|AJU)(\.\s*|\s+)/i;

/**
 * Separa nome e transportadora de um campo de pessoa (REGRAS §8, decisões 4 e 5):
 *   "AG. MAURICIO (MARCONI)"        -> { nome: "MAURICIO", transportadora: "MARCONI" }
 *   "AGR. PAULO RODRIGUES"          -> { nome: "PAULO RODRIGUES", transportadora: null }
 *   "MOT. LUIS CLAUDIO"             -> { nome: "LUIS CLAUDIO", transportadora: null }
 *   "AJU. ALEX ALVES SILVA"         -> { nome: "ALEX ALVES SILVA", transportadora: null }
 *   "CAIO DIAS (CONECTA)"           -> { nome: "CAIO DIAS", transportadora: "CONECTA" }
 *   "ROBERTO- OMEGA" (formato antigo) -> transportadora "OMEGA"
 *   "AGR. EDNEY ... SILVA / EDUARDO" -> nome = parte antes da barra
 * Prefixos AG., AGR., MOT. e AJU. são descartados (fica só o nome).
 */
export function pessoa(v: unknown): { nome: string; transportadora: string | null } {
  const bruto = texto(v);
  let s = bruto.replace(PREFIXOS, '');
  let transportadora: string | null = null;

  const par = s.match(/\(([^)]+)\)\s*$/);
  if (par) {
    transportadora = par[1].trim();
    s = s.slice(0, par.index).trim();
  } else {
    const hif = s.match(/^(.+?)\s*-\s*([A-ZÀ-Ú]+)$/);
    if (hif) {
      s = hif[1].trim();
      transportadora = hif[2].trim();
    }
  }
  s = s.split('/')[0].trim();
  return { nome: s, transportadora: transportadora === 'PROPRIO' ? 'PRÓPRIO' : transportadora };
}

/** Nome para exibir e buscar: com a transportadora entre parênteses, quando houver. */
export const rotuloPessoa = (nome: string, transportadora: string | null | undefined) => (nome && transportadora ? `${nome} (${transportadora})` : nome);

/** Rota: "APOIO X" e "X APOIO" são a rota X (REGRAS §8, decisão 7). */
export function rota(v: unknown): string {
  return texto(v).replace(/^APOIO\s+/, '').replace(/\s+APOIO$/, '').trim();
}

/** Setor responsável: corrige variações de acento (LOGISTICA -> LOGÍSTICA). */
export function setor(v: unknown): string {
  const k = chave(v);
  const mapa: Record<string, string> = {
    LOGISTICA: 'LOGÍSTICA',
    COMERCIAL: 'COMERCIAL',
    TRANSPORTADORA: 'TRANSPORTADORA',
    FISCAL: 'FISCAL',
    TI: 'TI',
  };
  return mapa[k] ?? texto(v);
}

/** Tratativa da devolução: CANCELAR | REENTREGA (aceita variações). */
export function tratativa(v: unknown): 'CANCELAR' | 'REENTREGA' | null {
  const k = chave(v);
  if (k.startsWith('CANCEL')) return 'CANCELAR';
  if (k.startsWith('REENT')) return 'REENTREGA';
  return null;
}

/**
 * Datas chegam como número serial do Excel (46339 = 13/11/2026), texto ISO
 * ou dd/mm/aaaa. Correções de ano (sempre com aviso):
 *  - ano < 100 vira 20xx ("25/09/0026" -> 2026-09-25);
 *  - ano fora de 2000–2099 (ex.: "27/10/206") usa `anoReferencia`, o ano da linha válida anterior da mesma aba.
 * Retorna 'AAAA-MM-DD' ou null.
 */
export function data(v: unknown, anoReferencia?: number): { iso: string | null; corrigida: boolean } {
  if (v instanceof Date && !isNaN(v.getTime())) return { iso: v.toISOString().slice(0, 10), corrigida: false };
  if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(String(v).trim())) {
    const serial = Math.floor(Number(v));
    const ms = Date.UTC(1899, 11, 30) + serial * 86_400_000;
    return { iso: new Date(ms).toISOString().slice(0, 10), corrigida: false };
  }
  const s = String(v ?? '').trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return { iso: `${iso[1]}-${iso[2]}-${iso[3]}`, corrigida: false };
  const br = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (br) {
    let ano = Number(br[3]);
    let corrigida = false;
    if (ano < 100) {
      ano += 2000;
      corrigida = true;
    } else if (ano < 2000 || ano > 2099) {
      if (!anoReferencia) return { iso: null, corrigida: false };
      ano = anoReferencia;
      corrigida = true;
    }
    const dia = Number(br[1]), mes = Number(br[2]);
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return { iso: null, corrigida: false };
    return { iso: `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`, corrigida };
  }
  return { iso: null, corrigida: false };
}
