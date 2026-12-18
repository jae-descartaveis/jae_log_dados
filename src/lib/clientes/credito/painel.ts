import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/servidor';
import type { ConfigAgente } from './banco';
import type { Recomendacao, Regra } from './tipos';

/**
 * Aba Agente (só administrador do portal, 18/12/2026): configuração, piloto e o comparativo entre o parecer do agente
 * e a decisão das analistas. Lê com a chave do servidor; a página confere antes que o usuário é administrador.
 */

type Linha = Record<string, unknown>;
const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

export interface ConfigAdmin extends ConfigAgente {
  limiteMinimo: number;
  pilotoInicio: string;
  pilotoDias: number;
}

export interface UsuarioCadastro {
  id: string;
  nome: string;
}

export type Comparacao = 'concorda' | 'diverge' | 'critico' | 'encaminhou' | 'pendente' | 'automatica';

export interface LinhaComparativo {
  solicitacaoId: string;
  numero: number;
  razao: string;
  analisadaEm: string;
  agente: Recomendacao | null;
  limiteAgente: number | null;
  confianca: number | null;
  humano: 'aprovada' | 'recusada' | null;
  limiteHumano: number | null;
  limitePedido: number;
  por: string;
  comparacao: Comparacao;
}

export interface Comparativo {
  desde: string;
  linhas: LinhaComparativo[];
  decididas: number;
  concorda: number;
  diverge: number;
  critico: number;
  encaminhou: number;
  pendentes: number;
  automaticas: number;
  /** Concordância só entre os casos em que o agente tomou posição (aprovar ou recusar). */
  taxaConcordancia: number | null;
  /** Entre os aprovados pelos dois: limite do agente a até 20% do limite da analista. */
  limiteProximo: number | null;
  limiteComparados: number;
  /** Casos decididos em que o agente tomou posição (não encaminhou). */
  taxaPosicao: number | null;
}

const APROVADA = ['aprovada', 'cadastrada_sig'];

/** Classifica um caso: o agente concorda com a analista, diverge, ou aprovaria quem ela recusou (crítico). */
export function comparar(agente: Recomendacao | null, humano: 'aprovada' | 'recusada' | null, automatica: boolean): Comparacao {
  if (automatica) return 'automatica';
  if (!humano) return 'pendente';
  if (!agente || agente === 'analista') return 'encaminhou';
  if (humano === 'aprovada') return agente === 'aprovar' ? 'concorda' : 'diverge';
  return agente === 'recusar' ? 'concorda' : 'critico';
}

export function resumir(linhas: LinhaComparativo[], desde: string): Comparativo {
  const conta = (c: Comparacao) => linhas.filter((l) => l.comparacao === c).length;
  const concorda = conta('concorda');
  const diverge = conta('diverge');
  const critico = conta('critico');
  const encaminhou = conta('encaminhou');
  const posicao = concorda + diverge + critico;
  const ambos = linhas.filter((l) => l.humano === 'aprovada' && l.agente === 'aprovar' && l.limiteAgente !== null && (l.limiteHumano ?? 0) > 0);
  const proximos = ambos.filter((l) => Math.abs((l.limiteAgente as number) - (l.limiteHumano as number)) <= 0.2 * (l.limiteHumano as number)).length;
  const decididas = posicao + encaminhou;
  return {
    desde,
    linhas,
    decididas,
    concorda,
    diverge,
    critico,
    encaminhou,
    pendentes: conta('pendente'),
    automaticas: conta('automatica'),
    taxaConcordancia: posicao ? concorda / posicao : null,
    limiteProximo: ambos.length ? proximos / ambos.length : null,
    limiteComparados: ambos.length,
    taxaPosicao: decididas ? posicao / decididas : null,
  };
}

export interface Memoria {
  clientes: number;
  comPagamento: number;
  atrasaram: number;
  ultimoCodigo: number;
  ultimaImportacao: string;
}

async function lerMemoria(sb: ReturnType<typeof supabaseAdmin>): Promise<Memoria> {
  const base = () => sb.from('cli_credito_historico').select('sig_cod', { count: 'exact', head: true }).neq('origem', 'sig_ignorado');
  const [t, p, a, u] = await Promise.all([
    base(),
    base().not('comportamento_em', 'is', null),
    base().gt('maior_atraso_dias', 15),
    sb.from('cli_credito_historico').select('sig_cod, importado_em').order('sig_cod', { ascending: false }).limit(1),
  ]);
  return {
    clientes: t.count ?? 0,
    comPagamento: p.count ?? 0,
    atrasaram: a.count ?? 0,
    ultimoCodigo: Number(u.data?.[0]?.sig_cod) || 0,
    ultimaImportacao: txt(u.data?.[0]?.importado_em),
  };
}

export async function carregarPainelAgente(): Promise<{ cfg: ConfigAdmin; regras: Regra[]; usuarios: UsuarioCadastro[]; comparativo: Comparativo; memoria: Memoria }> {
  const sb = supabaseAdmin();
  const [r, c, u] = await Promise.all([
    sb.from('cli_credito_regras').select('*').order('ordem').order('id'),
    sb.from('cli_config').select('chave, valor').like('chave', 'agente_%'),
    sb.from('perfis').select('id, nome').eq('ativo', true).eq('papel_clientes', 'admin').order('nome'),
  ]);
  const m = new Map((c.data ?? []).map((l) => [txt(l.chave), txt(l.valor)]));
  const modo = m.get('agente_modo');
  const cfg: ConfigAdmin = {
    modo: modo === 'automatico' || modo === 'desligado' ? modo : 'sugestao',
    alcada: Number(m.get('agente_alcada')) || 0,
    limiteMinimo: Number(m.get('agente_limite_minimo')) || 0,
    confiancaMinima: Number(m.get('agente_confianca_minima') ?? 0.8) || 0.8,
    fontesObrigatorias: (m.get('agente_fontes_obrigatorias') ?? '').split(',').map((x) => x.trim()).filter(Boolean),
    usuarioId: m.get('agente_usuario_id') ?? '',
    modoCobranca: m.get('agente_modo_cobranca') ?? '',
    prazoPagamento: m.get('agente_prazo_pagamento') ?? '',
    pilotoInicio: m.get('agente_piloto_inicio') ?? '',
    pilotoDias: Number(m.get('agente_piloto_dias')) || 7,
  };
  const regras = ((r.data ?? []) as Linha[]).map((l) => ({
    id: Number(l.id),
    ordem: Number(l.ordem),
    ativo: l.ativo === true,
    tipoCliente: l.tipo_cliente as Regra['tipoCliente'],
    nome: txt(l.nome),
    fator: txt(l.fator),
    operador: l.operador as Regra['operador'],
    valor: txt(l.valor),
    efeito: l.efeito as Regra['efeito'],
    parametro: num(l.parametro),
    explicacao: txt(l.explicacao),
  }));
  const usuarios = (u.data ?? []).map((x) => ({ id: txt(x.id), nome: txt(x.nome) }));
  // Comparativo: desde o início do piloto; sem piloto, os últimos 30 dias.
  const desde = cfg.pilotoInicio || new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [comparativo, memoria] = await Promise.all([montarComparativo(sb, desde), lerMemoria(sb)]);
  return { cfg, regras, usuarios, comparativo, memoria };
}

async function montarComparativo(sb: ReturnType<typeof supabaseAdmin>, desde: string): Promise<Comparativo> {
  const { data: an } = await sb
    .from('cli_credito_analises')
    .select('solicitacao_id, criada_em, recomendacao, limite_sugerido, confianca, aprovada_automaticamente')
    .eq('situacao', 'concluida')
    .gte('criada_em', desde)
    .order('criada_em', { ascending: false })
    .limit(2000);
  const porSol = new Map<string, Linha[]>();
  for (const a of an ?? []) {
    const k = txt(a.solicitacao_id);
    porSol.set(k, [...(porSol.get(k) ?? []), a]);
  }
  const ids = [...porSol.keys()];
  const sols = new Map<string, Linha>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await sb
      .from('cli_solicitacoes')
      .select('id, numero, razao, etapa, limite_solicitado, limite_aprovado, decidida_em, decidida_por')
      .in('id', ids.slice(i, i + 100));
    for (const s of data ?? []) sols.set(txt(s.id), s);
  }
  const pessoas = [...new Set([...sols.values()].map((s) => txt(s.decidida_por)).filter(Boolean))];
  const nomes = new Map<string, string>();
  if (pessoas.length) {
    const { data } = await sb.from('perfis').select('id, nome').in('id', pessoas);
    for (const p of data ?? []) nomes.set(txt(p.id), txt(p.nome));
  }
  const linhas: LinhaComparativo[] = [];
  for (const [id, lista] of porSol) {
    const s = sols.get(id);
    if (!s) continue;
    const etapa = txt(s.etapa);
    const humano = APROVADA.includes(etapa) ? 'aprovada' : etapa === 'recusada' ? 'recusada' : null;
    const decidida = txt(s.decidida_em);
    // O parecer que vale é o último antes da decisão (o que a analista tinha na tela).
    const a = (decidida ? lista.find((x) => txt(x.criada_em) <= decidida) : null) ?? lista[0];
    const automatica = a.aprovada_automaticamente === true;
    linhas.push({
      solicitacaoId: id,
      numero: Number(s.numero),
      razao: txt(s.razao),
      analisadaEm: txt(a.criada_em),
      agente: (a.recomendacao ?? null) as Recomendacao | null,
      limiteAgente: num(a.limite_sugerido),
      confianca: num(a.confianca),
      humano,
      limiteHumano: humano === 'aprovada' ? num(s.limite_aprovado) : null,
      limitePedido: Number(s.limite_solicitado) || 0,
      por: automatica ? 'Agente' : nomes.get(txt(s.decidida_por)) ?? '',
      comparacao: comparar((a.recomendacao ?? null) as Recomendacao | null, humano, automatica),
    });
  }
  linhas.sort((x, y) => y.analisadaEm.localeCompare(x.analisadaEm));
  return resumir(linhas, desde);
}
