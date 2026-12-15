import type { CasoSemelhante, Decisao, Fatores, Recomendacao, Regra, RegraAvaliada, ValorFator } from './tipos';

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

// ---------- Decisão final ----------

export interface Config {
  modo: 'desligado' | 'sugestao' | 'automatico';
  alcada: number;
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
