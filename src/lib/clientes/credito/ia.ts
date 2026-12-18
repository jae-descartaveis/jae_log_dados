import 'server-only';
import type { CasoSemelhante, Fatores, PerfilHistorico, RegraAvaliada, ResultadoFonte } from './tipos';
import { NOME_FATOR, NOME_FONTE } from './tipos';
import type { ParecerIa } from './regras';
import { ATIVIDADES } from '../opcoesSig';

const LISTA_ATIVIDADES = ATIVIDADES.map((a) => a.descricao);

/**
 * Agente de crédito: parecer escrito pela IA (Claude, API da Anthropic). A IA recebe só os fatores normalizados, as
 * regras avaliadas e as decisões anteriores parecidas, e devolve um parecer estruturado (ferramenta obrigatória).
 * As regras continuam valendo por cima do que ela disser (regras.ts, decidir).
 *
 * Sem ANTHROPIC_API_KEY_CREDITO (ou a geral ANTHROPIC_API_KEY), ou se a API falhar, o parecer sai das próprias regras (parecerSemIa): o agente segue
 * funcionando, só manda tudo para o setor.
 */

const API = 'https://api.anthropic.com/v1/messages';
export const MODELO = process.env.AGENTE_CREDITO_MODELO || 'claude-sonnet-5-5';
/** Chave própria do agente (workspace separado no Claude Console, custo segmentado); a geral é reserva. */
const chave = () => process.env.ANTHROPIC_API_KEY_CREDITO || process.env.ANTHROPIC_API_KEY || '';
export const iaConfigurada = () => !!chave();

export interface EntradaIa {
  codigo: string;
  tipo: 'PJ' | 'PF';
  razao: string;
  uf: string;
  limiteSolicitado: number;
  condicaoSolicitada: string;
  compraMensal: number | null;
  observacoes: string;
  ramo: string;
  fatores: Fatores;
  consultas: ResultadoFonte[];
  regras: RegraAvaliada[];
  casos: CasoSemelhante[];
  /** Como a JAE cadastrou clientes parecidos no SIG (null = sem base ou pessoa física). */
  memoria?: PerfilHistorico | null;
  alcada: number;
}

const SISTEMA = `Você é o analista de crédito da JAE Descartáveis, distribuidora de descartáveis e produtos de limpeza que vende a prazo para empresas e pessoas físicas.
Sua tarefa: dar um parecer sobre o pedido de limite de crédito de um cliente novo, para o setor de cadastro.

Como decidir:
- As REGRAS da empresa são obrigatórias. Regra acionada com efeito "recusar" ou "analista" já decide o encaminhamento; não contrarie. Regra "limite_maximo" é teto.
- Use as DECISÕES ANTERIORES do setor como referência de como a empresa costuma decidir casos parecidos (limite aprovado em relação ao pedido, motivos de recusa). Diga quais casos pesaram.
- Use só os dados fornecidos. Dado ausente ou consulta que falhou: diga que faltou e reduza a confiança; nunca invente.
- Não use, nem mencione, características pessoais sensíveis (raça, religião, gênero, saúde, opinião política etc.). A análise é só financeira e comercial.
- Prefira aprovar um limite MENOR que o pedido a recusar, quando os dados permitirem. Limite 0 significa venda só à vista.
- PRIMEIRA LIBERAÇÃO (cliente que ainda não compra na JAE): o limite vem dos SEMELHANTES. Comece pelo limite usual (mediana) do recorte e fique entre o usual e o limite alto usual. Serasa, Receita e Sintegra servem para reduzir, encurtar o prazo ou mandar para o setor, não para subir acima do limite alto usual. A exceção é outra unidade da mesma rede com limite maior: aí siga a rede. O sistema corta qualquer limite acima disso.
- CLIENTE QUE JÁ COMPRA NA JAE (sig.ja_cliente = sim): o histórico dele no SIG vale mais que os semelhantes. Bom pagador (sig.bom_pagador = sim) sustenta subir o crédito: use como referência o limite atual (sig.limite_atual) e o faturado em 12 meses (sig.faturado_12m); um aumento até cerca de 1,5x o maior entre o limite atual e a compra média mensal é coerente. Cliente que atrasa ou tem título vencido: não suba e mande para o setor.
- Use a MEMÓRIA DO SIG (clientes parecidos já cadastrados) para calibrar limite e condição: fique normalmente entre o limite usual e o limite alto usual do recorte. Acima do limite alto usual, só com justificativa nos dados (capital social alto, empresa antiga, primeiro pedido informado, outra unidade da mesma rede com limite maior) e diga qual.

Padrões observados no SIG (176 clientes cadastrados de 13/11 a 16/12/2026):
- O limite padrão de cliente novo é R$ 1.000 (38% dos casos); depois R$ 2.000 (16%). Só ~6% passaram de R$ 5.000, sempre por motivo específico.
- 40% entram à vista (depósito, prazo 001). Ficam à vista com mais frequência: MEI/empresário individual (80%), clínicas e serviços de saúde (70%), serviços de escritório (83%). Ficam a prazo com mais frequência: capital acima de R$ 1 milhão (81%), filial de empresa (80%), cliente de grupo/rede do SIG (96%), varejo (76%).
- A prazo, o padrão é boleto 28 dias (metade dos casos). Prazo de 7 dias aparece para empresa muito nova ou limite pequeno.
- Empresa com menos de 1 ano a prazo: limite mediano R$ 1.000. Limites de R$ 300 a 500 aparecem em empresa recém-aberta ou risco incerto.
- Quando o primeiro pedido é conhecido, o setor costuma dar um limite que cobre esse pedido arredondado para cima (ex.: pedido R$ 2.597 → limite R$ 2.600).
- Unidades da mesma rede (mesma raiz de CNPJ) recebem a mesma condição entre si; siga a rede quando houver.
- Quando a memória mostrar como os parecidos estão pagando, isso pesa mais que o limite que eles receberam: atraso frequente entre parecidos pede limite menor ou prazo mais curto; parecidos pagando em dia sustentam o limite usual.
- Confiança: 0,9 ou mais só quando todas as consultas responderam, nenhuma regra pediu análise e os casos parecidos apontam na mesma direção.

O parecer é texto interno do setor de cadastro (o vendedor não vê): em português, direto, no máximo 12 linhas, citando os números que pesaram.`;

const FERRAMENTA = {
  name: 'registrar_parecer',
  description: 'Registra o parecer de crédito da solicitação.',
  input_schema: {
    type: 'object',
    properties: {
      recomendacao: { type: 'string', enum: ['aprovar', 'recusar', 'analista'], description: 'aprovar, recusar ou analista (mandar para uma pessoa do setor decidir)' },
      limite_sugerido: { type: 'number', description: 'Limite de crédito sugerido em reais (0 = só à vista). Não passe do pedido.' },
      condicao_sugerida: { type: 'string', description: 'Condição de pagamento sugerida, ex.: "28 dias", "à vista nas 3 primeiras compras". Vazio se não houver.' },
      confianca: { type: 'number', description: 'De 0 a 1.' },
      fatores_decisivos: { type: 'array', items: { type: 'string' }, description: 'Até 5 fatores que mais pesaram, cada um em uma frase curta.' },
      parecer: { type: 'string', description: 'Parecer para o setor de cadastro.' },
      atividade_sig: { type: 'string', enum: LISTA_ATIVIDADES, description: 'Atividade do cliente no SIG (aba Parâmetros), pela atividade/CNAE. GERAL ou OUTROS só se nenhuma servir.' },
    },
    required: ['recomendacao', 'limite_sugerido', 'confianca', 'fatores_decisivos', 'parecer', 'atividade_sig'],
  },
} as const;

const moeda = (v: number | null) => (v === null ? '-' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));

function montarMensagem(e: EntradaIa): string {
  const fatores = Object.entries(e.fatores)
    .filter(([, v]) => v !== null && v !== '')
    .map(([k, v]) => `- ${NOME_FATOR.get(k) ?? k}: ${v}`)
    .join('\n');
  const consultas = e.consultas
    .map((c) => `- ${NOME_FONTE[c.fonte]}: ${c.ok ? (c.naoSeAplica ? 'não se aplica' : 'respondeu') : c.configurada ? `FALHOU (${c.erro})` : 'NÃO CONFIGURADA (sem dados)'}${c.resumo.length ? `\n    ${c.resumo.join('\n    ')}` : ''}`)
    .join('\n');
  const regras = e.regras
    .map((r) => `- [${r.resultado === 'acionada' ? 'ACIONADA' : r.resultado === 'sem_dado' ? 'sem dado' : 'ok'}] ${r.nome} (efeito: ${r.efeito}${r.parametro !== null ? ` ${r.parametro}` : ''}; valor: ${r.valor ?? '-'})`)
    .join('\n');
  const casos = e.casos.length
    ? e.casos
        .map((c) => `- CAD-${String(c.numero).padStart(4, '0')} (semelhança ${Math.round(c.semelhanca * 100)}%): ${c.tipo}, ${c.uf}, CNAE ${c.cnae || '-'}, pediu ${moeda(c.limiteSolicitado)} → ${c.decisao === 'aprovada' ? `APROVADO ${moeda(c.limiteAprovado)}${c.condicao ? ` (${c.condicao})` : ''}` : `RECUSADO: ${c.motivo}`}${c.parecer ? `\n    Parecer: ${c.parecer.replace(/\s+/g, ' ')}` : ''}`)
        .join('\n')
    : '(nenhuma decisão anterior registrada ainda)';
  const m = e.memoria;
  const linhaHist = (c: PerfilHistorico['exemplos'][number]) =>
    `- SIG ${c.sigCod} ${c.razao.slice(0, 40)}: ${c.porte || '-'}, CNAE ${c.cnae} ${c.cnaeDescricao.slice(0, 40)}, ${c.idadeMeses === null ? 'idade -' : `${c.idadeMeses} meses`}, capital ${moeda(c.capitalSocial)} → ${moeda(c.limite)} ${c.modoCobranca} ${c.prazo}${c.maiorAtrasoDias === null || c.maiorAtrasoDias === undefined ? '' : c.maiorAtrasoDias > 15 ? `, ATRASOU ${c.maiorAtrasoDias} dias` : ', paga em dia'}`;
  const memoria = m
    ? `Recorte: ${m.segmento} (${m.n} clientes). Limite: usual (mediana) ${moeda(m.mediana)}, faixa comum ${moeda(m.p25)} a ${moeda(m.p75)} (limite alto usual). A prazo: ${m.pctPrazo}%${m.prazoComum ? ` (mais comum ${m.prazoComum})` : ''}.${m.pctAtraso !== null ? ` Pagamento: dos ${m.comHistorico} parecidos com histórico, ${m.pctAtraso}% atrasaram mais de 15 dias.` : ''}
${m.rede.length ? `Mesma raiz de CNPJ (rede) já no SIG:\n${m.rede.map(linhaHist).join('\n')}\n` : ''}Mais parecidos:
${m.exemplos.map(linhaHist).join('\n')}`
    : '(sem base histórica para este cliente)';
  return `Solicitação ${e.codigo}
Cliente: ${e.razao} (${e.tipo === 'PJ' ? 'empresa' : 'pessoa física'}, ${e.uf})
Limite pedido: ${moeda(e.limiteSolicitado)} · Condição pedida: ${e.condicaoSolicitada || '-'} · Compra mensal prevista: ${moeda(e.compraMensal)}
Ramo informado pelo vendedor: ${e.ramo || '-'}
Observações do vendedor: ${e.observacoes || '-'}
Alçada do agente para aprovar sozinho: ${moeda(e.alcada)}

CONSULTAS
${consultas}

FATORES
${fatores || '(nenhum)'}

REGRAS DA EMPRESA
${regras || '(nenhuma ativa)'}

DECISÕES ANTERIORES PARECIDAS
${casos}

MEMÓRIA DO SIG (como a JAE cadastrou clientes parecidos)
${memoria}

Registre o parecer com a ferramenta registrar_parecer.`;
}

async function chamar(e: EntradaIa, lembrete: boolean) {
  // O claude-sonnet-5-5 não aceita tool_choice "tool"/"any" (400 em 16/12/2026): pede a ferramenta em "auto" e,
  // se a IA responder só em texto, insiste uma vez.
  const conteudo = montarMensagem(e) + (lembrete ? '\n\nIMPORTANTE: responda chamando a ferramenta registrar_parecer, não em texto.' : '');
  return fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': chave(), 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: MODELO,
      max_tokens: 4000,
      system: SISTEMA,
      tools: [FERRAMENTA],
      tool_choice: { type: 'auto' },
      messages: [{ role: 'user', content: conteudo }],
    }),
    signal: AbortSignal.timeout(90_000),
    cache: 'no-store',
  });
}

type CorpoIa = { content?: { type: string; input?: Record<string, unknown> }[]; error?: { message?: string }; model?: string } | null;

export async function parecerIa(e: EntradaIa): Promise<ParecerIa & { modelo: string; decisivos: string[] }> {
  let r = await chamar(e, false);
  let corpo = (await r.json().catch(() => null)) as CorpoIa;
  if (r.ok && !corpo?.content?.some((c) => c.type === 'tool_use')) {
    r = await chamar(e, true);
    corpo = (await r.json().catch(() => null)) as CorpoIa;
  }
  if (!r.ok) throw new Error(`IA respondeu ${r.status}: ${corpo?.error?.message ?? ''}`.trim());
  const ent = corpo?.content?.find((c) => c.type === 'tool_use')?.input;
  if (!ent) throw new Error('A IA não devolveu o parecer.');
  const rec = ent.recomendacao === 'aprovar' || ent.recomendacao === 'recusar' ? ent.recomendacao : 'analista';
  const decisivos = Array.isArray(ent.fatores_decisivos) ? ent.fatores_decisivos.map(String).slice(0, 5) : [];
  const parecer = String(ent.parecer ?? '').trim();
  return {
    recomendacao: rec,
    limite: Math.max(0, Number(ent.limite_sugerido) || 0),
    condicao: String(ent.condicao_sugerida ?? '').slice(0, 80),
    confianca: Math.max(0, Math.min(1, Number(ent.confianca) || 0)),
    parecer: decisivos.length ? `${parecer}\n\nPesou: ${decisivos.join(' · ')}` : parecer,
    decisivos,
    atividade: LISTA_ATIVIDADES.includes(String(ent.atividade_sig)) ? String(ent.atividade_sig) : '',
    modelo: corpo?.model ?? MODELO,
  };
}

/** Parecer sem IA: resume as regras. Confiança baixa de propósito (nunca aprova sozinho assim). */
export function parecerSemIa(e: EntradaIa, motivo: string): ParecerIa & { modelo: string } {
  const acionadas = e.regras.filter((r) => r.resultado === 'acionada');
  const linhas = [
    `Parecer gerado só pelas regras (${motivo}).`,
    acionadas.length ? `Regras acionadas: ${acionadas.map((r) => r.nome).join('; ')}.` : 'Nenhuma regra acionada.',
    ...e.consultas.filter((c) => !c.ok).map((c) => `${NOME_FONTE[c.fonte]}: ${c.configurada ? c.erro : 'não configurada'}.`),
    ...(e.memoria
      ? [`Memória do SIG (${e.memoria.segmento}, ${e.memoria.n} clientes): limite usual ${moeda(e.memoria.mediana)}, faixa ${moeda(e.memoria.p25)} a ${moeda(e.memoria.p75)}, ${e.memoria.pctPrazo}% a prazo.`]
      : []),
  ];
  return { recomendacao: 'analista', limite: e.limiteSolicitado, condicao: '', confianca: 0.3, parecer: linhas.join('\n'), atividade: '', modelo: 'regras' };
}
