/**
 * Transportadora e equipe de um romaneio, lidas do cabeçalho do "Relatório Realizado da Carga" do Fusion
 * (decisões de 10/12/2026; docs/monitoramento/TRANSPORTADORAS.md).
 *
 * - Transportadora: entre [ ] ou ( ) na "Descrição Veículo" (ex.: "QOX7E93 DAVI IVECO [BARRETO]").
 *   Sem colchete, vale uma palavra da descrição (a última primeiro) só se ela já apareceu entre colchetes em outro romaneio
 *   (ex.: "PEY1F60 GALDENCIO"); esses casos ficam marcados para conferência. JAE ou nada = veículo da JAE.
 * - Equipe: nomes SEMPRE como estão no romaneio. No Fusion os campos vêm trocados: o campo "Motorista"
 *   costuma trazer o ajudante ("AJU. FELIPE DANTAS", "JOÃO VITOR LLP4E02") e "Ajudante N" traz o motorista
 *   agregado ("AG. JONES BRAGA (BARRETO)"). Por isso a função vem do prefixo: AG./AGR./MOT. = motorista;
 *   AJU. ou sem prefixo = ajudante. "EXTRA BONGO - CHAPA" e parecidos = texto genérico, não é pessoa.
 * - Ajudante da transportadora: o texto entre ( ) (ou depois de " - ") é a mesma transportadora do veículo
 *   ou PRÓPRIO ("próprio é da transportadora mesmo", 11/12/2026). JAE ou nada = da JAE.
 * - Ajudante da CONECTA (empresa de mão de obra, 130 por ajudante): marcado (CONECTA) ou o texto genérico
 *   "EXTRA BONGO - CHAPA", que é como o Fusion mostra o ajudante da Conecta.
 * - Apelidos (11/12/2026): ARLINDO e JUNIOR são a mesma; o custo do SR. PAULO entra no JUNIOR; DEIVID = BARRETO.
 */

export type FuncaoEquipe = 'motorista' | 'ajudante' | 'generico';

export interface PessoaRomaneio {
  /** Campo do Fusion de onde veio: motorista, ajudante1..ajudante4. */
  campo: string;
  nome: string;
  prefixo: string | null;
  funcao: FuncaoEquipe;
  transportadora: string | null;
  daTransportadora: boolean;
}

export interface CabecalhoRomaneio {
  veiculoDescricao: string | null;
  tipoVeiculo: string | null;
  /** Textos brutos: { motorista, ajudante1, ... } sem os "Indefinido". */
  campos: Record<string, string>;
  /** Quilometragem como está no romaneio ("418 KM 6033 m" = 418,6033 km; ver lerKm). */
  kmTexto?: string | null;
  /** "Destino:" do romaneio (ex.: "LAGOS"). */
  destino?: string | null;
  /** "Data Início" e "Data Término" como estão no romaneio ("11/12/2026 06:00", "11/12/2026 13:49:50"). */
  inicioTexto?: string | null;
  terminoTexto?: string | null;
  /** Campos do relatório "Apuração de Frete" (migração 0055): "1694939", "565,73", "13.743,02", "18". */
  cargaErp?: string | null;
  pesoTexto?: string | null;
  valorCargaTexto?: string | null;
  entregasTexto?: string | null;
}

/** "13.743,02" -> 13743.02; null se não for número. */
export function lerNumeroBR(texto: string | null | undefined): number | null {
  const t = (texto ?? '').trim();
  if (!/^[\d.]+(,\d+)?$/.test(t)) return null;
  return Number(t.replace(/\./g, '').replace(',', '.'));
}

export interface RomaneioTransportadora {
  placa: string | null;
  tipoVeiculo: string | null;
  transportadora: string | null;
  transportadoraSemColchete: boolean;
  equipe: PessoaRomaneio[];
  ajudantes: number;
  ajudantesDaTransportadora: number;
  /** Ajudantes da Conecta (marcados ou "EXTRA ... CHAPA"). */
  ajudantesConecta: number;
}

const PLACA = /\b[A-Z]{3} ?[0-9][A-Z0-9][0-9]{2}\b/;
/** Vínculos que não são transportadora de veículo (JAE, a própria transportadora ou a empresa de mão de obra). */
const NAO_TRANSPORTADORA = new Set(['JAE', 'PROPRIO', 'PROPRIA', 'CONECTA']);
const PROPRIO = new Set(['PROPRIO', 'PROPRIA']);
/** Outros nomes da mesma transportadora. */
export const APELIDOS: Record<string, string> = { ARLINDO: 'JUNIOR', 'SR.PAULO': 'JUNIOR', 'SR. PAULO': 'JUNIOR', 'SR PAULO': 'JUNIOR', DEIVID: 'BARRETO' };
const canonica = (t: string | null) => (t ? (APELIDOS[t] ?? t) : null);

/** "11/12/2026 13:49:50" (hora de São Paulo) -> ISO em UTC; null se não for data. */
export function lerDataHora(texto: string | null | undefined): string | null {
  const m = (texto ?? '').match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return new Date(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:${m[6] ?? '00'}-03:00`).toISOString();
}

/**
 * "418 KM 6033 m" -> 418,6033 e "137 KM 731 m" -> 137,0731: o número depois de KM são 4 casas decimais
 * (conferido em 11/12/2026 pelo km excedente: 137,0731 km -> 495 + 2 x 37,0731 = 569,15). Em poucos
 * romaneios o Fusion calcula o custo com uma km até 1 km diferente da que mostra (ver custo-transportadora.ts).
 */
export function lerKm(texto: string | null | undefined): number | null {
  const m = (texto ?? '').match(/(\d+)\s*KM(?:\s*(\d+)\s*m)?/i);
  return m ? Number(m[1]) + Number(m[2] ?? 0) / 10000 : null;
}

/** Maiúsculas, sem acento e sem espaços duplicados. */
export const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

const indefinido = (s: string | null | undefined) => !s || /^indefinido$/i.test(s.trim());

/** Texto entre [ ] ou ( ), sem placa (ex.: "(PROPRIO LRX5H28)" -> "PROPRIO"). */
function entreMarcas(s: string): string | null {
  const m = s.match(/\[([^\]]+)\]/) ?? s.match(/\(([^)]+)\)/);
  if (!m) return null;
  const t = normalizar(m[1].replace(PLACA, ''));
  return t || null;
}

export function lerVeiculo(descricao: string | null, conhecidas: Set<string>) {
  if (!descricao) return { placa: null, transportadora: null, semColchete: false };
  const d = normalizar(descricao);
  const placa = d.match(PLACA)?.[0] ?? null;
  let t = entreMarcas(d);
  let semColchete = false;
  if (!t) {
    // "PEY1F60 GALDENCIO", "LTF2D54 BONGO-GALDENCIO", "KZR3G22 SPRINTER - OMEGA": qualquer palavra que seja uma
    // transportadora conhecida (a última primeiro), para o título escrito diferente não virar veículo da JAE.
    const palavras = d.replace(PLACA, '').trim().split(/[\s\-/]+/).filter(Boolean).reverse();
    const achada = palavras.find((p) => conhecidas.has(p));
    if (achada) {
      t = achada;
      semColchete = true;
    }
  }
  if (t && NAO_TRANSPORTADORA.has(t)) t = null;
  return { placa, transportadora: canonica(t), semColchete };
}

export function lerPessoa(campo: string, texto: string, transportadoraVeiculo: string | null): PessoaRomaneio {
  let s = normalizar(texto);
  // "AG. JONES", "AG JONES" e "AG.COSME" (sem espaço).
  const pm = s.match(/^(AGR|AG|MOT|AJU|AJ)(?:\.\s*|\s+)/);
  const prefixo = pm ? pm[1] : null;
  if (pm) s = s.slice(pm[0].length);
  let transportadora = entreMarcas(s);
  s = s.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ');
  if (!transportadora) {
    // "AGR. RENAN - GALDENCIO", "ROBERTO- OMEGA", "GUILHERME-OMEGA"
    const traco = s.match(/\s*-\s*([A-Z ]+)$/);
    if (traco) {
      transportadora = normalizar(traco[1]);
      s = s.slice(0, traco.index);
    }
  }
  const nome = normalizar(s.replace(PLACA, ' ').replace(/\s-\s*$/, ''));
  const generico = /^EXTRA\b|\bCHAPA\b/.test(normalizar(texto));
  const funcao: FuncaoEquipe = generico ? 'generico' : prefixo && /^(AGR|AG|MOT)$/.test(prefixo) ? 'motorista' : 'ajudante';
  transportadora = canonica(transportadora);
  const daTransportadora =
    !!transportadora && !!transportadoraVeiculo && (PROPRIO.has(transportadora) || transportadora === transportadoraVeiculo);
  return { campo, nome, prefixo, funcao, transportadora, daTransportadora };
}

export function lerRomaneio(cab: CabecalhoRomaneio, conhecidas: Set<string>): RomaneioTransportadora {
  const v = lerVeiculo(cab.veiculoDescricao, conhecidas);
  const equipe = Object.entries(cab.campos)
    .filter(([, t]) => !indefinido(t))
    .map(([campo, t]) => lerPessoa(campo, t, v.transportadora));
  const aj = equipe.filter((p) => p.funcao === 'ajudante');
  return {
    placa: v.placa,
    tipoVeiculo: cab.tipoVeiculo && !indefinido(cab.tipoVeiculo) ? normalizar(cab.tipoVeiculo) : null,
    transportadora: v.transportadora,
    transportadoraSemColchete: v.semColchete,
    equipe,
    ajudantes: aj.length,
    ajudantesDaTransportadora: aj.filter((p) => p.daTransportadora).length,
    ajudantesConecta: equipe.filter((p) => p.funcao === 'generico' || (p.funcao === 'ajudante' && p.transportadora === 'CONECTA')).length,
  };
}

/** Transportadoras que aparecem entre colchetes/parênteses nas descrições (base para os casos sem colchete). */
export function transportadorasConhecidas(descricoes: (string | null)[]): Set<string> {
  const r = new Set<string>();
  for (const d of descricoes) {
    const t = d ? entreMarcas(normalizar(d)) : null;
    if (t && !NAO_TRANSPORTADORA.has(t)) r.add(canonica(t)!);
  }
  return r;
}
