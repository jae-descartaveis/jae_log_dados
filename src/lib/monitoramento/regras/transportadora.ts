/**
 * Transportadora e equipe de um romaneio, lidas do cabeçalho do "Relatório Realizado da Carga" do Fusion
 * (decisões de 10/12/2026; docs/monitoramento/TRANSPORTADORAS.md).
 *
 * - Transportadora: entre [ ] ou ( ) na "Descrição Veículo" (ex.: "QOX7E93 DAVI IVECO [BARRETO]").
 *   Sem colchete, vale a última palavra só se ela já apareceu entre colchetes em outro romaneio
 *   (ex.: "PEY1F60 GALDENCIO"); esses casos ficam marcados para conferência. JAE ou nada = veículo da JAE.
 * - Equipe: nomes SEMPRE como estão no romaneio. No Fusion os campos vêm trocados: o campo "Motorista"
 *   costuma trazer o ajudante ("AJU. FELIPE DANTAS", "JOÃO VITOR LLP4E02") e "Ajudante N" traz o motorista
 *   agregado ("AG. JONES BRAGA (BARRETO)"). Por isso a função vem do prefixo: AG./AGR./MOT. = motorista;
 *   AJU. ou sem prefixo = ajudante. "EXTRA BONGO - CHAPA" e parecidos = texto genérico, não é pessoa.
 * - Ajudante da transportadora: o texto entre ( ) (ou depois de " - ") é a mesma transportadora do veículo.
 *   PRÓPRIO, JAE, CONECTA ou nada = não é da transportadora.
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
}

export interface RomaneioTransportadora {
  placa: string | null;
  tipoVeiculo: string | null;
  transportadora: string | null;
  transportadoraSemColchete: boolean;
  equipe: PessoaRomaneio[];
  ajudantes: number;
  ajudantesDaTransportadora: number;
}

const PLACA = /\b[A-Z]{3} ?[0-9][A-Z0-9][0-9]{2}\b/;
/** Vínculos que não são transportadora (a pessoa é da JAE ou de outra empresa de mão de obra). */
const NAO_TRANSPORTADORA = new Set(['JAE', 'PROPRIO', 'PROPRIA', 'CONECTA']);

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
    // "PEY1F60 GALDENCIO", "LTF2D54 BONGO-GALDENCIO", "KZR3G22 SPRINTER - OMEGA"
    const ultima = d.replace(PLACA, '').trim().split(/[\s-]+/).pop() ?? '';
    if (ultima && conhecidas.has(ultima)) {
      t = ultima;
      semColchete = true;
    }
  }
  if (t && NAO_TRANSPORTADORA.has(t)) t = null;
  return { placa, transportadora: t, semColchete };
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
  const daTransportadora = !!transportadora && !!transportadoraVeiculo && !NAO_TRANSPORTADORA.has(transportadora) && transportadora === transportadoraVeiculo;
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
  };
}

/** Transportadoras que aparecem entre colchetes/parênteses nas descrições (base para os casos sem colchete). */
export function transportadorasConhecidas(descricoes: (string | null)[]): Set<string> {
  const r = new Set<string>();
  for (const d of descricoes) {
    const t = d ? entreMarcas(normalizar(d)) : null;
    if (t && !NAO_TRANSPORTADORA.has(t)) r.add(t);
  }
  return r;
}
