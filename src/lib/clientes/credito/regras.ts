import type { CasoSemelhante, ClienteHistorico, PerfilHistorico, Decisao, Fatores, Recomendacao, Regra, RegraAvaliada, ValorFator } from './tipos';

/**
 * Agente de crédito: partes determinísticas (sem banco e sem IA, testadas em scripts/clientes/testar-agente.ts).
 * - avaliarRegras: aplica as regras da tabela cli_credito_regras aos fatores.
 * - semelhanca: nota de 0 a 1 entre a solicitação e uma decisão anterior.
 * - decidir: junta regras, parecer da IA e configuração na recomendação final e diz se o agente pode aprovar sozinho.
 */

const normal = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
const vazio = (v: ValorFator) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

function compara(v: ValorFator, op: Regra['operador'], alvo: string): boolean | null {
  if (op === 'vazio') return vazio(v);
  if (op === 'preenchido') return !vazio(v);
  if (vazio(v)) return null; // sem dado: a regra não decide
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  const a = Number(alvo.replace(',', '.'));
  const numerico = Number.isFinite(n) && Number.isFinite(a) && alvo.trim() !== '';
  switch (op) {
    case '<': return numerico ? n < a : null;
    case '<=': return numerico ? n <= a : null;
    case '>': return numerico ? n > a : null;
    case '>=': return numerico ? n >= a : null;
    case '=': return numerico ? n === a : normal(String(v)) === normal(alvo);
    case '<>': return numerico ? n !== a : normal(String(v)) !== normal(alvo);
    case 'contem': return normal(String(v)).includes(normal(alvo));
  }
}

export function avaliarRegras(regras: Regra[], fatores: Fatores, tipo: 'PJ' | 'PF'): RegraAvaliada[] {
  return regras
    .filter((r) => r.ativo && (r.tipoCliente === 'todos' || r.tipoCliente === tipo))
    .sort((a, b) => a.ordem - b.ordem || a.id - b.id)
    .map((r) => {
      const valor = fatores[r.fator] ?? null;
      const c = compara(valor, r.operador, r.valor);
      return { id: r.id, nome: r.nome, fator: r.fator, efeito: r.efeito, parametro: r.parametro, valor, resultado: c === null ? 'sem_dado' : c ? 'acionada' : 'nao_acionada' };
    });
}

// ---------- Casos semelhantes ----------

export interface CasoBase {
  numero: number;
  decisao: Decisao;
  tipo: 'PJ' | 'PF';
  uf: string;
  cnae: string;
  ramo: string;
  limiteSolicitado: number;
  limiteAprovado: number | null;
  compraMensal: number | null;
  condicao: string;
  motivo: string;
  parecer: string;
  decididaEm: string;
}

const divisaoCnae = (c: string) => c.replace(/\D/g, '').slice(0, 2);
const proximidade = (a: number | null, b: number | null) => {
  if (a === null || b === null || a <= 0 || b <= 0) return null;
  // 1 quando iguais; 0,5 quando um é ~3x o outro.
  return 1 / (1 + Math.abs(Math.log(a / b)) / Math.log(3));
};

/** Nota de 0 a 1. Pesos: valor pedido 35%, atividade (CNAE) 30%, tipo 15%, UF 10%, compra mensal 10%. */
export function semelhanca(alvo: Omit<CasoBase, 'numero' | 'decisao' | 'limiteAprovado' | 'condicao' | 'motivo' | 'parecer' | 'decididaEm'>, c: CasoBase): number {
  let soma = 0;
  let pesos = 0;
  const somar = (peso: number, nota: number | null) => {
    if (nota === null) return;
    soma += peso * nota;
    pesos += peso;
  };
  somar(0.35, proximidade(alvo.limiteSolicitado, c.limiteSolicitado));
  const da = divisaoCnae(alvo.cnae);
  const dc = divisaoCnae(c.cnae);
  somar(0.3, da && dc ? (alvo.cnae.replace(/\D/g, '') === c.cnae.replace(/\D/g, '') ? 1 : da === dc ? 0.7 : 0) : alvo.ramo && c.ramo ? (normal(alvo.ramo) === normal(c.ramo) ? 0.8 : 0) : null);
  somar(0.15, alvo.tipo === c.tipo ? 1 : 0);
  somar(0.1, alvo.uf && c.uf ? (alvo.uf === c.uf ? 1 : 0) : null);
  somar(0.1, proximidade(alvo.compraMensal, c.compraMensal));
  return pesos ? Math.round((soma / pesos) * 100) / 100 : 0;
}

/** As n decisões mais parecidas, com pelo menos uma recusa quando houver (para a IA ver os dois lados). */
export function casosSemelhantes(alvo: Parameters<typeof semelhanca>[0], base: CasoBase[], n = 8): CasoSemelhante[] {
  const notas = base.map((c) => ({ c, s: semelhanca(alvo, c) })).sort((a, b) => b.s - a.s || b.c.decididaEm.localeCompare(a.c.decididaEm));
  const escolhidos = notas.slice(0, n);
  if (!escolhidos.some((x) => x.c.decisao === 'recusada')) {
    const recusa = notas.find((x) => x.c.decisao === 'recusada');
    if (recusa && escolhidos.length) escolhidos[escolhidos.length - 1] = recusa;
  }
  return escolhidos.map(({ c, s }) => ({
    numero: c.numero,
    decisao: c.decisao,
    tipo: c.tipo,
    uf: c.uf,
    cnae: c.cnae,
    limiteSolicitado: c.limiteSolicitado,
    limiteAprovado: c.limiteAprovado,
    condicao: c.condicao,
    motivo: c.motivo,
    parecer: c.parecer.slice(0, 600),
    decididaEm: c.decididaEm,
    semelhanca: s,
  }));
}

// ---------- Memória do SIG (clientes já cadastrados) ----------

export interface AlvoHistorico {
  cnpj: string;
  cnae: string;
  porte: string;
  idadeMeses: number | null;
  capitalSocial: number | null;
  mei: boolean;
  limiteSolicitado: number;
}

const aVista = (c: ClienteHistorico) => c.modoCobranca === 'DEP' && /^0*1$/.test(c.prazo.trim());
const faixaIdade = (m: number | null) => (m === null ? '?' : m < 12 ? '<1' : m < 36 ? '1-3' : m < 120 ? '3-10' : '10+');
const quartil = (v: number[], q: number) => {
  if (!v.length) return 0;
  const o = [...v].sort((a, b) => a - b);
  const pos = (o.length - 1) * q;
  const i = Math.floor(pos);
  return Math.round(o[i] + (o[Math.min(i + 1, o.length - 1)] - o[i]) * (pos - i));
};
/** Nota de 0 a 1 entre o alvo e um cliente do SIG: CNAE (exato 1 / divisão 0,6), porte, faixa de idade, capital. */
function parecido(a: AlvoHistorico, c: ClienteHistorico): number {
  const ca = a.cnae.replace(/\D/g, '');
  const cc = c.cnae.replace(/\D/g, '');
  let s = 0;
  s += 0.4 * (ca && ca === cc ? 1 : ca.slice(0, 2) && ca.slice(0, 2) === cc.slice(0, 2) ? 0.6 : 0);
  s += 0.2 * (a.porte && a.porte === c.porte ? 1 : 0);
  s += 0.2 * (faixaIdade(a.idadeMeses) === faixaIdade(c.idadeMeses) ? 1 : 0);
  s += 0.2 * (proximidade(a.capitalSocial, c.capitalSocial) ?? 0);
  return Math.round(s * 100) / 100;
}

/**
 * Perfil dos clientes parecidos já cadastrados no SIG. Recorte do mais específico ao mais geral, o primeiro com pelo
 * menos `minimo` clientes: CNAE (divisão) + porte → CNAE → porte + idade → porte → todos. Clientes da mesma raiz de
 * CNPJ (rede) vêm à parte. Base vazia = null.
 */
export function perfilHistorico(a: AlvoHistorico, base: ClienteHistorico[], minimo = 5): PerfilHistorico | null {
  const raiz = a.cnpj.replace(/\D/g, '').slice(0, 8);
  const outros = base.filter((c) => c.cnpj.replace(/\D/g, '') !== a.cnpj.replace(/\D/g, ''));
  if (!outros.length) return null;
  const div = a.cnae.replace(/\D/g, '').slice(0, 2);
  const recortes: [string, (c: ClienteHistorico) => boolean][] = [
    [`CNAE ${div} + ${a.porte}`, (c) => !!div && !!a.porte && c.cnae.startsWith(div) && c.porte === a.porte],
    [`CNAE ${div}`, (c) => !!div && c.cnae.startsWith(div)],
    [`${a.porte} + idade ${faixaIdade(a.idadeMeses)} anos`, (c) => !!a.porte && c.porte === a.porte && faixaIdade(c.idadeMeses) === faixaIdade(a.idadeMeses)],
    [a.porte, (c) => !!a.porte && c.porte === a.porte],
    ['todos os clientes novos', () => true],
  ];
  if (a.mei) recortes.unshift(['MEI', (c) => c.mei]);
  let segmento = recortes[recortes.length - 1][0];
  let grupo = outros;
  for (const [nome, f] of recortes) {
    const g = outros.filter(f);
    if (g.length >= minimo) {
      segmento = nome;
      grupo = g;
      break;
    }
  }
  const limites = grupo.map((c) => c.limite);
  const prazos = new Map<string, number>();
  for (const c of grupo) if (!aVista(c)) prazos.set(`${c.modoCobranca} ${c.prazo}`, (prazos.get(`${c.modoCobranca} ${c.prazo}`) ?? 0) + 1);
  const comHist = grupo.filter((c) => c.maiorAtrasoDias !== null && c.maiorAtrasoDias !== undefined);
  const prazoComum = [...prazos.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? '';
  return {
    segmento,
    n: grupo.length,
    p25: quartil(limites, 0.25),
    mediana: quartil(limites, 0.5),
    p75: quartil(limites, 0.75),
    pctPrazo: Math.round((grupo.filter((c) => !aVista(c)).length / grupo.length) * 100),
    prazoComum,
    comHistorico: comHist.length,
    pctAtraso: comHist.length >= 5 ? Math.round((comHist.filter((c) => (c.maiorAtrasoDias as number) > 15).length / comHist.length) * 100) : null,
    rede: raiz.length === 8 ? outros.filter((c) => c.cnpj.replace(/\D/g, '').startsWith(raiz)).slice(0, 10) : [],
    exemplos: outros
      .map((c) => ({ c, s: parecido(a, c) }))
      .sort((x, y) => y.s - x.s || y.c.cadastradoEm.localeCompare(x.c.cadastradoEm))
      .slice(0, 6)
      .map((x) => x.c),
  };
}

/**
 * Primeira liberação (cliente novo na JAE): o limite segue os semelhantes (combinado em 18/12/2026). Teto = limite alto
 * usual (3º quartil) dos parecidos, ou o maior limite de outra unidade da mesma rede, o que for maior. Sem base (menos
 * de 5 parecidos) ou cliente antigo: sem teto.
 */
export function tetoSemelhantes(p: PerfilHistorico | null, jaCliente: unknown): number | null {
  if (!p || jaCliente !== 'nao' || p.n < 5 || p.p75 <= 0) return null;
  return Math.max(p.p75, ...p.rede.map((c) => c.limite));
}

/** Fatores historico.* para as regras (regra 18: pedido acima de 2x o limite alto usual). */
export function fatoresHistorico(p: PerfilHistorico | null, limiteSolicitado: number): Fatores {
  if (!p) return {};
  return {
    'historico.limite_usual': p.mediana,
    'historico.limite_alto_usual': p.p75,
    'historico.pct_a_prazo': p.pctPrazo,
    'historico.acima_do_usual': p.n >= 5 && p.p75 > 0 ? (limiteSolicitado > 2 * p.p75 ? 'sim' : 'nao') : null,
    'historico.pct_atraso': p.pctAtraso,
    'historico.rede_limite': p.rede.length ? Math.max(...p.rede.map((c) => c.limite)) : null,
  };
}

// ---------- Decisão final ----------

export interface Config {
  modo: 'desligado' | 'sugestao' | 'automatico';
  alcada: number;
  /** Menor limite que aprova sozinho (faixa de atuação: limiteMinimo até alcada). */
  limiteMinimo?: number;
  confiancaMinima: number;
  fontesObrigatorias: string[];
  modoCobranca: string;
  prazoPagamento: string;
}

export interface ParecerIa {
  recomendacao: Recomendacao;
  limite: number;
  condicao: string;
  confianca: number;
  parecer: string;
  /** Atividade do SIG sugerida (lista ATIVIDADES); vazio = não sabe. */
  atividade: string;
}

export interface Final {
  recomendacao: Recomendacao;
  limite: number;
  condicao: string;
  confianca: number;
  /** Pode aprovar sozinho. */
  automatica: boolean;
  /** Motivos (curtos) de não aprovar sozinho; vazio quando automatica. */
  motivos: string[];
}

/**
 * As regras mandam; a IA só decide dentro do que as regras deixam:
 * - regra "recusar" acionada → recomenda recusa (nunca recusa sozinho);
 * - regra "analista" acionada → vai para o setor;
 * - teto de limite: o menor entre o pedido, o sugerido pela IA e as regras "limite_maximo" acionadas.
 */
export function decidir(p: {
  regras: RegraAvaliada[];
  ia: ParecerIa;
  limiteSolicitado: number;
  cfg: Config;
  fontesOk: string[];
  etapa: string;
  vendedorSig: number | null;
  /** Mesma raiz de CNPJ de cliente numa rede/grupo do SIG (0070): grupo e tabela de rede quem define é o setor. */
  grupoRede?: boolean;
}): Final {
  const acionadas = p.regras.filter((r) => r.resultado === 'acionada');
  const recusar = acionadas.filter((r) => r.efeito === 'recusar');
  const analista = acionadas.filter((r) => r.efeito === 'analista');
  const tetos = acionadas.filter((r) => r.efeito === 'limite_maximo' && r.parametro !== null).map((r) => r.parametro as number);
  let recomendacao: Recomendacao = p.ia.recomendacao;
  if (recusar.length) recomendacao = 'recusar';
  else if (analista.length && recomendacao === 'aprovar') recomendacao = 'analista';
  const limite = Math.max(0, Math.min(p.limiteSolicitado, p.ia.limite, ...tetos));
  const confianca = Math.max(0, Math.min(1, p.ia.confianca));

  const motivos: string[] = [];
  if (recusar.length) motivos.push(`Regra de recusa: ${recusar.map((r) => r.nome).join('; ')}`);
  if (analista.length) motivos.push(`Regra pede análise: ${analista.map((r) => r.nome).join('; ')}`);
  if (!recusar.length && !analista.length && recomendacao !== 'aprovar') motivos.push('O parecer recomenda análise do setor');
  if (p.cfg.modo !== 'automatico') motivos.push('Agente no modo sugestão');
  if (limite > p.cfg.alcada) motivos.push(`Limite acima da alçada do agente (${p.cfg.alcada.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})`);
  if ((p.cfg.limiteMinimo ?? 0) > 0 && limite < (p.cfg.limiteMinimo ?? 0))
    motivos.push(`Limite abaixo da faixa do agente (mínimo ${(p.cfg.limiteMinimo ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})`);
  if (limite < p.limiteSolicitado && recomendacao === 'aprovar') motivos.push('Limite sugerido menor que o pedido');
  if (confianca < p.cfg.confiancaMinima) motivos.push(`Confiança ${Math.round(confianca * 100)}% abaixo do mínimo`);
  const faltam = p.cfg.fontesObrigatorias.filter((f) => !p.fontesOk.includes(f));
  if (faltam.length) motivos.push(`Consulta sem resposta: ${faltam.join(', ')}`);
  if (!p.vendedorSig) motivos.push('Código do vendedor no SIG desconhecido');
  if (!p.cfg.modoCobranca || !p.cfg.prazoPagamento) motivos.push('Modo de cobrança ou prazo do SIG não configurados para o agente');
  if (!p.ia.atividade) motivos.push('Atividade do SIG não definida');
  if (p.grupoRede) motivos.push('CNPJ de empresa que está num grupo do SIG (rede)');
  if (p.etapa !== 'recebida') motivos.push('Uma pessoa do cadastro já pegou a solicitação');

  // Só deixa de aprovar sozinho por recomendação diferente de aprovar ou pelos motivos acima.
  const automatica = recomendacao === 'aprovar' && motivos.length === 0;
  return { recomendacao, limite: Math.round(limite * 100) / 100, condicao: p.ia.condicao, confianca, automatica, motivos };
}
