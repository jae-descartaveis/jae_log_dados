/**
 * Custo de cada romaneio por transportadora, CALCULADO pela tabela (regra passada pelo usuário em
 * 11/12/2026; docs/monitoramento/TRANSPORTADORAS.md). O Fusion muda o "CUSTO / FRETE" sozinho depois do
 * fechamento, nos dois sentidos, então o valor dele fica só para conferência.
 *
 *   custo da transportadora = frete + ajudantes da transportadora x valor por ajudante
 *   frete = valor base do veículo + km excedente (R$ 2,00 por km acima de 100, para quem cobra km)
 *   CONECTA (à parte) = ajudantes da Conecta x 130
 *
 * Quando a tabela não explica o valor do Fusion (veículo sem valor base, rota longa com valor fechado,
 * romaneio sem km), o frete é o da PRIMEIRA leitura do Fusion e o romaneio fica marcado para conferência.
 */
import { lerRomaneio, normalizar, type CabecalhoRomaneio } from './transportadora';

export interface TabelaFrete {
  /** Por transportadora (nome canônico). */
  transportadoras: Map<string, { taxaAjudante: number | null; cobraKm: boolean; confirmado: boolean }>;
  /** Valor base por tipo de veículo (normalizado). */
  veiculos: Map<string, { valorBase: number; confirmado: boolean }>;
  kmFranquia: number;
  valorKm: number;
  kmConfirmado: boolean;
  valorAjudanteConecta: number;
}

export type VinculoAjudante = 'transportadora' | 'conecta' | 'jae';

export interface AjudanteCusto {
  nome: string;
  vinculo: VinculoAjudante;
  /** De onde veio: romaneio do Fusion, planilha diária ou os dois. */
  fonte: 'romaneio' | 'planilha' | 'ambos';
}

export interface EntradaCusto {
  data: string;
  idCarga: string;
  cabecalho: CabecalhoRomaneio;
  /** Km já convertido (romaneios_fusion.km). */
  km: number | null;
  destino: string | null;
  /** Ajudantes da planilha diária com o vínculo dela (PRÓPRIO, CONECTA ou vazio). */
  planilha: { nome: string; vinculo: string | null }[];
  /** Primeira leitura do Fusion (custos_romaneio.custo) e a última (custo_ultimo). */
  fusionPrimeiro: number | null;
  fusionUltimo: number | null;
  rota?: string;
}

export interface CustoRomaneio {
  data: string;
  idCarga: string;
  rota: string;
  /** null = veículo da JAE (só entra o custo da Conecta). */
  transportadora: string | null;
  veiculo: string | null;
  tipoVeiculo: string | null;
  km: number | null;
  destino: string | null;
  ajudantes: AjudanteCusto[];
  /** Frete (base + km, ou o do Fusion quando a tabela não explica). */
  frete: number;
  origemFrete: 'tabela' | 'fusion' | 'nenhum';
  base: number | null;
  kmExcedente: number;
  taxaAjudante: number | null;
  valorAjudantes: number;
  /** Custo da transportadora = frete + ajudantes dela. */
  total: number;
  /** Ajudantes da Conecta x 130 (à parte). */
  valorConecta: number;
  fusionPrimeiro: number | null;
  fusionUltimo: number | null;
  /** Calculado - Fusion hoje (null = sem leitura do Fusion). */
  diferencaFusion: number | null;
  /** O que conferir neste romaneio (vazio = tudo explicado pela tabela). */
  pontos: string[];
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const brl = (x: number) => x.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const primeiroNome = (n: string) => normalizar(n).split(' ')[0] ?? '';

/** Junta os ajudantes do romaneio (nomes valem do romaneio) com os da planilha (2º ajudante, vínculo). */
export function juntarAjudantes(entrada: EntradaCusto, conhecidas: Set<string>) {
  const t = lerRomaneio(entrada.cabecalho, conhecidas);
  const lista: (AjudanteCusto & { generico?: boolean })[] = [];
  for (const p of t.equipe) {
    if (p.funcao === 'motorista') continue;
    if (p.funcao === 'generico') {
      lista.push({ nome: p.nome, vinculo: 'conecta', fonte: 'romaneio', generico: true });
      continue;
    }
    const v: VinculoAjudante = p.daTransportadora ? 'transportadora' : p.transportadora === 'CONECTA' ? 'conecta' : 'jae';
    lista.push({ nome: p.nome, vinculo: v, fonte: 'romaneio' });
  }
  for (const pl of entrada.planilha) {
    if (!pl.nome.trim()) continue;
    const vinc = pl.vinculo ? normalizar(pl.vinculo) : '';
    const vPl: VinculoAjudante = /^PROPRI/.test(vinc) ? (t.transportadora ? 'transportadora' : 'jae') : vinc === 'CONECTA' ? 'conecta' : 'jae';
    const pn = primeiroNome(pl.nome);
    // Mesmo nome no romaneio: vale o nome do romaneio; a marcação de qualquer um dos dois conta.
    const igual = lista.find((a) => a.fonte === 'romaneio' && !a.generico && primeiroNome(a.nome) === pn);
    if (igual) {
      igual.fonte = 'ambos';
      if (igual.vinculo === 'jae') igual.vinculo = vPl;
      continue;
    }
    // "EXTRA BONGO - CHAPA" do romaneio = o ajudante da Conecta que a planilha nomeia.
    const chapa = vPl === 'conecta' ? lista.find((a) => a.generico && a.fonte === 'romaneio') : undefined;
    if (chapa) {
      chapa.nome = normalizar(pl.nome);
      chapa.fonte = 'ambos';
      chapa.generico = false;
      continue;
    }
    lista.push({ nome: normalizar(pl.nome), vinculo: vPl, fonte: 'planilha' });
  }
  return { romaneio: t, ajudantes: lista.map(({ nome, vinculo, fonte }) => ({ nome, vinculo, fonte })) };
}

export function calcularCusto(entrada: EntradaCusto, tabela: TabelaFrete, conhecidas: Set<string>): CustoRomaneio {
  const { romaneio: t, ajudantes } = juntarAjudantes(entrada, conhecidas);
  const pontos: string[] = [];
  const nTransp = ajudantes.filter((a) => a.vinculo === 'transportadora').length;
  const nConecta = ajudantes.filter((a) => a.vinculo === 'conecta').length;
  const valorConecta = r2(nConecta * tabela.valorAjudanteConecta);
  const { fusionPrimeiro, fusionUltimo, km } = entrada;
  const comum = {
    data: entrada.data,
    idCarga: entrada.idCarga,
    rota: entrada.rota ?? '',
    transportadora: t.transportadora,
    veiculo: entrada.cabecalho.veiculoDescricao,
    tipoVeiculo: t.tipoVeiculo,
    km,
    destino: entrada.destino,
    ajudantes,
    valorConecta,
    fusionPrimeiro,
    fusionUltimo,
  };

  if (!t.transportadora) {
    return { ...comum, frete: 0, origemFrete: 'nenhum', base: null, kmExcedente: 0, taxaAjudante: null, valorAjudantes: 0, total: 0, diferencaFusion: null, pontos };
  }

  const tr = tabela.transportadoras.get(t.transportadora);
  if (!tr) pontos.push(`Transportadora ${t.transportadora} fora da tabela de valores.`);
  if (t.transportadoraSemColchete) pontos.push(`Veículo sem [ ] no Fusion: "${entrada.cabecalho.veiculoDescricao}".`);
  const taxa = tr?.taxaAjudante ?? null;
  if (nTransp > 0 && taxa === null) pontos.push(`Valor por ajudante da ${t.transportadora} a confirmar.`);
  const valorAjudantes = r2(nTransp * (taxa ?? 0));

  const veic = t.tipoVeiculo ? tabela.veiculos.get(t.tipoVeiculo) : undefined;
  const cobraKm = tr?.cobraKm ?? false;
  let frete: number;
  let origemFrete: CustoRomaneio['origemFrete'] = 'tabela';
  let base: number | null = veic?.valorBase ?? null;
  let kmExcedente = 0;

  // Valores que a tabela explica: frete + 0..3 ajudantes da transportadora.
  const explica = (frete: number, v: number | null) => v !== null && [0, 1, 2, 3].some((j) => Math.abs(v - (frete + j * (taxa ?? 0))) <= 1);

  if (base === null) {
    origemFrete = 'fusion';
    frete = fusionPrimeiro ?? 0;
    pontos.push(`${t.tipoVeiculo ?? 'Veículo'} sem valor base na tabela: frete do Fusion (R$ ${brl(frete)}).`);
  } else if (cobraKm && km === null) {
    origemFrete = 'fusion';
    frete = fusionPrimeiro ?? base;
    pontos.push(`Sem a km do romaneio: frete do Fusion (R$ ${brl(frete)}).`);
  } else {
    kmExcedente = cobraKm && km !== null ? r2(Math.max(0, km - tabela.kmFranquia) * tabela.valorKm) : 0;
    frete = r2(base + kmExcedente);
    if (!explica(frete, fusionPrimeiro) && !explica(frete, fusionUltimo) && fusionPrimeiro !== null && fusionPrimeiro > frete + 1) {
      // Rota longa com valor fechado (Lagos 1.430, Resende 1.540...): vale o frete do Fusion.
      origemFrete = 'fusion';
      pontos.push(`Fusion acima da tabela (R$ ${brl(fusionPrimeiro)} × R$ ${brl(frete)} pela tabela${km !== null ? `, ${km.toFixed(0)} km` : ''}): rota com valor fechado? Vale o do Fusion.`);
      frete = fusionPrimeiro;
      base = null;
      kmExcedente = 0;
    }
  }
  if (kmExcedente > 0 && !tabela.kmConfirmado) pontos.push(`Km excedente (R$ ${brl(kmExcedente)}) a confirmar.`);

  const total = r2(frete + valorAjudantes);
  const diferencaFusion = fusionUltimo === null ? null : r2(total - fusionUltimo);
  if (diferencaFusion !== null && Math.abs(diferencaFusion) > 1) {
    const nAjFusion = taxa ? Math.round((fusionUltimo! - frete) / taxa) : null;
    const explicacao =
      taxa && nAjFusion !== null && Math.abs(fusionUltimo! - (frete + nAjFusion * taxa)) <= 1
        ? ` (o Fusion cobra ${nAjFusion} ajudante(s) da transportadora; romaneio e planilha mostram ${nTransp})`
        : '';
    pontos.push(`Fusion hoje R$ ${brl(fusionUltimo!)} × calculado R$ ${brl(total)}${explicacao}.`);
  }
  return { ...comum, frete, origemFrete, base, kmExcedente, taxaAjudante: taxa, valorAjudantes, total, diferencaFusion, pontos };
}

export interface ResumoTransportadora {
  transportadora: string;
  romaneios: number;
  frete: number;
  ajudantes: number;
  valorAjudantes: number;
  total: number;
  /** Romaneios com algo a conferir. */
  conferir: number;
  /** Soma do valor que o Fusion mostra hoje (conferência). */
  fusion: number;
}

/** Totais por transportadora, com a CONECTA numa linha própria (ajudantes x 130). */
export function resumirPorTransportadora(linhas: CustoRomaneio[]): ResumoTransportadora[] {
  const m = new Map<string, ResumoTransportadora>();
  const pega = (nome: string) => {
    let r = m.get(nome);
    if (!r) m.set(nome, (r = { transportadora: nome, romaneios: 0, frete: 0, ajudantes: 0, valorAjudantes: 0, total: 0, conferir: 0, fusion: 0 }));
    return r;
  };
  for (const l of linhas) {
    if (l.transportadora) {
      const r = pega(l.transportadora);
      r.romaneios++;
      r.frete += l.frete;
      r.ajudantes += l.ajudantes.filter((a) => a.vinculo === 'transportadora').length;
      r.valorAjudantes += l.valorAjudantes;
      r.total += l.total;
      r.fusion += l.fusionUltimo ?? 0;
      if (l.pontos.length) r.conferir++;
    }
    const nC = l.ajudantes.filter((a) => a.vinculo === 'conecta').length;
    if (nC) {
      const c = pega('CONECTA');
      c.romaneios++;
      c.ajudantes += nC;
      c.valorAjudantes += l.valorConecta;
      c.total += l.valorConecta;
    }
  }
  return [...m.values()]
    .map((r) => ({ ...r, frete: r2(r.frete), valorAjudantes: r2(r.valorAjudantes), total: r2(r.total), fusion: r2(r.fusion) }))
    .sort((a, b) => (a.transportadora === 'CONECTA' ? 1 : b.transportadora === 'CONECTA' ? -1 : b.total - a.total));
}
