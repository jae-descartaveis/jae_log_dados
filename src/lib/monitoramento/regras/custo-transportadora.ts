/**
 * Custo de cada romaneio por transportadora (decisões de 11/12/2026; docs/monitoramento/TRANSPORTADORAS.md).
 *
 * VALE O VALOR DO FUSION ASSIM QUE O ROMANEIO SAI (primeira leitura, custos_romaneio.custo): acontecem
 * situações específicas que nenhuma regra cobre. Depois o Fusion altera o valor sozinho; essa "volta" não
 * entra (fica só para conferência).
 *
 * A tabela de valores serve para EXPLICAR o valor, não para trocá-lo:
 *   valor = frete + ajudantes da transportadora x valor por ajudante
 *   frete = valor base do veículo (495 bongo/van/sprinter, 340 fiorino) + R$ 2,00 por km acima de 100 km
 *           (só para quem cobra km; Omega e Galdencio não cobram)
 * Pelo valor se sabe quantos ajudantes foram cobrados (ex.: Galdencio 835 = 495 + 2 x 170).
 * Quando a tabela não explica (caminhão, toco, rota com valor fechado, Wemerson...), o valor do Fusion vale
 * do mesmo jeito e o romaneio fica como "preço não padrão".
 *
 * CONECTA, à parte: 130 por ajudante da Conecta (não está no valor do Fusion).
 */
import { lerRomaneio, normalizar, type CabecalhoRomaneio } from './transportadora';

export interface TabelaFrete {
  /** Por transportadora (nome canônico). taxaAjudante null = não cobra por ajudante / valor à parte. */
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
  /** Primeira leitura do Fusion (custos_romaneio.custo, o valor que vale) e a última (custo_ultimo). */
  fusionPrimeiro: number | null;
  fusionUltimo: number | null;
  /** Quando a primeira leitura foi feita e quando o romaneio terminou (fechou) no Fusion. */
  lidoEm?: string | null;
  termino?: string | null;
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
  /** Ajudantes pelos nomes (romaneio, completado pela planilha). */
  ajudantes: AjudanteCusto[];
  /** VALOR do romaneio = primeira leitura do Fusion (null = ainda não lido). */
  total: number;
  /** A tabela explica o valor? false = situação específica (vale o do Fusion mesmo assim). */
  explicado: boolean;
  /** Partes do valor, quando a tabela explica: frete (base + km) e ajudantes cobrados. */
  frete: number | null;
  base: number | null;
  kmExcedente: number;
  taxaAjudante: number | null;
  /** Ajudantes da transportadora cobrados no valor (pelo valor; null = não dá para saber). */
  ajudantesCobrados: number | null;
  valorAjudantes: number | null;
  /** Ajudantes da Conecta x 130 (à parte). */
  valorConecta: number;
  fusionPrimeiro: number | null;
  fusionUltimo: number | null;
  /** O Fusion mudou o valor depois da primeira leitura ("a volta"; não entra). */
  mudouDepois: boolean;
  /** Primeira leitura feita depois do término do romaneio: o valor pode já ter sido alterado. */
  lidoDepoisDoTermino: boolean;
  /** O que conferir neste romaneio (vazio = nada). */
  pontos: string[];
  /** Campos do relatório "Apuração de Frete" (migração 0055); vêm do cabeçalho do Fusion. */
  placa?: string | null;
  cargaErp?: string | null;
  peso?: number | null;
  valorCarga?: number | null;
  entregas?: number | null;
  /** Romaneio compilado (mais antigo que parametros_frete.dias_detalhe): só o resultado, sem o texto bruto. */
  compilado?: boolean;
}

/** Resultado guardado quando o romaneio é compilado (colunas da migração 0055 em romaneios_fusion). */
export interface CustoCompiladoBanco {
  preco_padrao: boolean;
  custo_base: number | null;
  custo_km_extra: number | null;
  ajudantes_cobrados: number | null;
  valor_ajudantes: number | null;
  valor_conecta: number;
  ajudantes_nomes: string | null;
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

/**
 * Quantos ajudantes (0 a 4) explicam o valor a partir do frete; null = não explica. Folga de R$ 1,00, ou de
 * 1 km (R$ 2,00) quando há km excedente: o Fusion às vezes calcula com uma km um pouco diferente da que mostra.
 */
function ajudantesNoValor(valor: number, frete: number, taxa: number | null, folga: number): number | null {
  if (Math.abs(valor - frete) <= folga) return 0;
  if (!taxa) return null;
  const n = Math.round((valor - frete) / taxa);
  return n >= 1 && n <= 4 && Math.abs(valor - (frete + n * taxa)) <= folga ? n : null;
}

export function calcularCusto(entrada: EntradaCusto, tabela: TabelaFrete, conhecidas: Set<string>): CustoRomaneio {
  const { romaneio: t, ajudantes } = juntarAjudantes(entrada, conhecidas);
  const pontos: string[] = [];
  const nConecta = ajudantes.filter((a) => a.vinculo === 'conecta').length;
  const { fusionPrimeiro, fusionUltimo, km } = entrada;
  const mudouDepois = fusionPrimeiro !== null && fusionUltimo !== null && Math.abs(fusionUltimo - fusionPrimeiro) > 0.009;
  const lidoDepoisDoTermino = !!entrada.lidoEm && !!entrada.termino && Date.parse(entrada.lidoEm) > Date.parse(entrada.termino);
  const base0 = {
    data: entrada.data,
    idCarga: entrada.idCarga,
    rota: entrada.rota ?? '',
    transportadora: t.transportadora,
    veiculo: entrada.cabecalho.veiculoDescricao,
    tipoVeiculo: t.tipoVeiculo,
    km,
    destino: entrada.destino,
    ajudantes,
    valorConecta: r2(nConecta * tabela.valorAjudanteConecta),
    fusionPrimeiro,
    fusionUltimo,
    mudouDepois,
    lidoDepoisDoTermino,
  };

  if (!t.transportadora) {
    return { ...base0, total: 0, explicado: true, frete: null, base: null, kmExcedente: 0, taxaAjudante: null, ajudantesCobrados: null, valorAjudantes: null, pontos };
  }

  const tr = tabela.transportadoras.get(t.transportadora);
  if (!tr) pontos.push(`Transportadora ${t.transportadora} sem cadastro na tabela de valores.`);
  if (t.transportadoraSemColchete) pontos.push(`Contado em ${t.transportadora}, mas o veículo está sem [ ] no Fusion: "${entrada.cabecalho.veiculoDescricao}".`);
  if (fusionPrimeiro === null) pontos.push('Romaneio ainda sem valor lido do Fusion.');
  if (lidoDepoisDoTermino) pontos.push('A primeira leitura foi depois do término do romaneio: o Fusion pode já ter alterado o valor.');

  const taxa = tr?.taxaAjudante ?? null;
  const base = t.tipoVeiculo ? (tabela.veiculos.get(t.tipoVeiculo)?.valorBase ?? null) : null;
  const total = fusionPrimeiro ?? 0;
  let frete: number | null = null;
  let kmExcedente = 0;
  let ajudantesCobrados: number | null = null;
  // Sem a km (romaneio lido antes de 11/12/2026), quem cobra km só é explicado se o valor não tiver excedente.
  if (base !== null && fusionPrimeiro !== null) {
    kmExcedente = tr?.cobraKm && km !== null ? r2(Math.max(0, km - tabela.kmFranquia) * tabela.valorKm) : 0;
    const f = r2(base + kmExcedente);
    ajudantesCobrados = ajudantesNoValor(fusionPrimeiro, f, taxa, kmExcedente > 0 ? tabela.valorKm : 1);
    if (ajudantesCobrados !== null) frete = f;
    else kmExcedente = 0;
  }
  const explicado = ajudantesCobrados !== null;
  return {
    ...base0,
    total,
    explicado,
    frete,
    base: explicado ? base : null,
    kmExcedente,
    taxaAjudante: taxa,
    ajudantesCobrados,
    valorAjudantes: explicado ? r2((ajudantesCobrados ?? 0) * (taxa ?? 0)) : null,
    pontos,
  };
}

/** Texto curto da composição do valor (relatório e detalhe do dashboard). */
export function composicao(l: CustoRomaneio): string {
  if (!l.transportadora) return 'veículo da JAE';
  if (l.fusionPrimeiro === null) return 'sem valor lido';
  if (!l.explicado) return `R$ ${brl(l.total)} do Fusion (preço não padrão)`;
  const partes = [`base R$ ${brl(l.base ?? 0)}`];
  if (l.kmExcedente) partes.push(`km excedente R$ ${brl(l.kmExcedente)}`);
  if (l.ajudantesCobrados) partes.push(`${l.ajudantesCobrados} ajudante(s) × R$ ${brl(l.taxaAjudante ?? 0)}`);
  return `${partes.join(' + ')} = R$ ${brl(l.total)}`;
}

export interface ResumoTransportadora {
  transportadora: string;
  romaneios: number;
  /** Soma do frete dos romaneios explicados pela tabela. */
  frete: number;
  /** Ajudantes cobrados (pelo valor) e quanto deram. */
  ajudantes: number;
  valorAjudantes: number;
  /** Romaneios com preço não padrão (situação específica) e o valor deles. */
  foraDaTabela: number;
  valorForaDaTabela: number;
  /** Total = soma dos valores da primeira leitura. */
  total: number;
  /** Romaneios com algo a conferir. */
  conferir: number;
  /** Soma do que o Fusion mostra hoje (com a "volta"; só conferência). */
  fusionHoje: number;
}

/** Totais por transportadora, com a CONECTA numa linha própria (ajudantes x 130). */
export function resumirPorTransportadora(linhas: CustoRomaneio[]): ResumoTransportadora[] {
  const m = new Map<string, ResumoTransportadora>();
  const pega = (nome: string) => {
    let r = m.get(nome);
    if (!r) m.set(nome, (r = { transportadora: nome, romaneios: 0, frete: 0, ajudantes: 0, valorAjudantes: 0, foraDaTabela: 0, valorForaDaTabela: 0, total: 0, conferir: 0, fusionHoje: 0 }));
    return r;
  };
  for (const l of linhas) {
    if (l.transportadora) {
      const r = pega(l.transportadora);
      r.romaneios++;
      r.total += l.total;
      r.fusionHoje += l.fusionUltimo ?? l.total;
      if (l.explicado) {
        r.frete += l.frete ?? 0;
        r.ajudantes += l.ajudantesCobrados ?? 0;
        r.valorAjudantes += l.valorAjudantes ?? 0;
      } else {
        r.foraDaTabela++;
        r.valorForaDaTabela += l.total;
      }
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
    .map((r) => ({ ...r, frete: r2(r.frete), valorAjudantes: r2(r.valorAjudantes), valorForaDaTabela: r2(r.valorForaDaTabela), total: r2(r.total), fusionHoje: r2(r.fusionHoje) }))
    .sort((a, b) => (a.transportadora === 'CONECTA' ? 1 : b.transportadora === 'CONECTA' ? -1 : b.total - a.total));
}

/** Partes do valor guardadas quando o romaneio é compilado (romaneios_fusion, migração 0055). */
export function compilarCusto(l: CustoRomaneio): CustoCompiladoBanco {
  return {
    preco_padrao: l.explicado,
    custo_base: l.base,
    custo_km_extra: l.explicado ? l.kmExcedente : null,
    ajudantes_cobrados: l.ajudantesCobrados,
    valor_ajudantes: l.valorAjudantes,
    valor_conecta: l.valorConecta,
    ajudantes_nomes: l.ajudantes.length ? l.ajudantes.map((a) => `${a.nome} (${a.vinculo})`).join(', ') : null,
  };
}

/** Romaneio compilado de volta ao formato da tela (mesmos campos; sem os avisos, que dependem do texto bruto). */
export function custoCompilado(
  r: CustoCompiladoBanco & { data: string; id_carga: string; transportadora: string | null; tipo_veiculo: string | null; veiculo_descricao: string | null; km: number | null; destino: string | null },
  fusionPrimeiro: number | null,
  fusionUltimo: number | null,
  taxaAjudante: number | null,
  rota?: string,
): CustoRomaneio {
  const ajudantes: AjudanteCusto[] = (r.ajudantes_nomes ?? '')
    .split(', ')
    .filter(Boolean)
    .map((x) => {
      const m = x.match(/^(.*) \((transportadora|conecta|jae)\)$/);
      return { nome: m ? m[1] : x, vinculo: (m ? m[2] : 'jae') as VinculoAjudante, fonte: 'romaneio' as const };
    });
  const explicado = !r.transportadora || r.preco_padrao;
  const base = r.custo_base === null ? null : Number(r.custo_base);
  const kmExtra = r.custo_km_extra === null ? 0 : Number(r.custo_km_extra);
  return {
    data: r.data,
    idCarga: r.id_carga,
    rota: rota ?? '',
    transportadora: r.transportadora,
    veiculo: r.veiculo_descricao,
    tipoVeiculo: r.tipo_veiculo,
    km: r.km,
    destino: r.destino,
    ajudantes,
    total: r.transportadora ? (fusionPrimeiro ?? 0) : 0,
    explicado,
    frete: explicado && base !== null ? r2(base + kmExtra) : null,
    base,
    kmExcedente: kmExtra,
    taxaAjudante,
    ajudantesCobrados: r.ajudantes_cobrados,
    valorAjudantes: r.valor_ajudantes === null ? null : Number(r.valor_ajudantes),
    valorConecta: Number(r.valor_conecta ?? 0),
    fusionPrimeiro,
    fusionUltimo,
    mudouDepois: fusionPrimeiro !== null && fusionUltimo !== null && Math.abs(fusionUltimo - fusionPrimeiro) > 0.009,
    lidoDepoisDoTermino: false,
    pontos: [],
    compilado: true,
  };
}
