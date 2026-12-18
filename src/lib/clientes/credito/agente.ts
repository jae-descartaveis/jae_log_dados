import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/servidor';
import { contribuintePorIE, FIXOS_SIG } from '../opcoesSig';
import { grupoPorRaiz } from '../roboSig';
import { consultarReceita, consultarSerasa, consultarSig, consultarSintegra, serasaAmbiente, type Pedido } from './fontes';
import { iaConfigurada, parecerIa, parecerSemIa, type EntradaIa } from './ia';
import { avaliarRegras, casosSemelhantes, decidir, fatoresHistorico, perfilHistorico, tetoSemelhantes, type CasoBase, type Config } from './regras';
import type { ClienteHistorico } from './tipos';
import CARGA_SIG from './historico-sig-2026-12.json';
import { NOME_RECOMENDACAO, type Fatores, type Regra, type ResultadoFonte } from './tipos';

/**
 * Agente de análise de crédito (migração 0071). Uma chamada = uma análise gravada em cli_credito_analises:
 *   1. consulta Receita, Sintegra, Serasa e o histórico no SIG2000 ao mesmo tempo;
 *   2. junta os fatores da solicitação (pedido e documentos);
 *   3. aplica as regras do setor (cli_credito_regras);
 *   4. separa as decisões anteriores mais parecidas;
 *   5. pede o parecer à IA (ou às regras, sem IA);
 *   6. decide: aprova sozinho (só modo automático, dentro da alçada, tudo certo) ou registra e deixa para o setor.
 * Roda no servidor com a chave secreta (o vendedor nunca vê a análise; o RLS só libera cadastro e consulta).
 */

type Linha = Record<string, unknown>;
const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export interface ResultadoAgente {
  ok: boolean;
  analiseId?: string;
  mensagem: string;
}

async function lerConfig(sb: ReturnType<typeof supabaseAdmin>): Promise<Config> {
  const { data } = await sb.from('cli_config').select('chave, valor').like('chave', 'agente_%');
  const c = new Map((data ?? []).map((l) => [txt(l.chave), txt(l.valor)]));
  const modo = c.get('agente_modo');
  return {
    modo: modo === 'automatico' || modo === 'desligado' ? modo : 'sugestao',
    alcada: Number(c.get('agente_alcada')) || 0,
    limiteMinimo: Number(c.get('agente_limite_minimo')) || 0,
    confiancaMinima: Number(c.get('agente_confianca_minima') ?? 0.8) || 0.8,
    fontesObrigatorias: (c.get('agente_fontes_obrigatorias') ?? '').split(',').map((x) => x.trim()).filter(Boolean),
    modoCobranca: (c.get('agente_modo_cobranca') ?? '').trim().toUpperCase(),
    prazoPagamento: (c.get('agente_prazo_pagamento') ?? '').trim(),
  };
}

const regraDe = (l: Linha): Regra => ({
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
});

/** Fatores dos documentos: obrigatórios sem arquivo e documentos ainda não conferidos. */
async function fatoresDocumentos(sb: ReturnType<typeof supabaseAdmin>, id: string, tipo: string): Promise<Fatores> {
  const [ex, arq, est] = await Promise.all([
    sb.from('cli_documentos_exigidos').select('nome, obrigatorio').eq('tipo', tipo).eq('ativo', true),
    sb.from('cli_arquivos').select('documento').eq('solicitacao_id', id),
    sb.from('cli_solicitacao_documentos').select('nome, estado').eq('solicitacao_id', id),
  ]);
  const comArquivo = new Set((arq.data ?? []).map((a) => txt(a.documento)));
  const estado = new Map((est.data ?? []).map((e) => [txt(e.nome), txt(e.estado)]));
  const lista = ex.data ?? [];
  return {
    'documentos.obrigatorios_faltando': lista.filter((d) => d.obrigatorio === true && !comArquivo.has(txt(d.nome)) && estado.get(txt(d.nome)) !== 'na').length,
    'documentos.nao_conferidos': lista.filter((d) => !['ok', 'na'].includes(estado.get(txt(d.nome)) ?? '')).length,
  };
}

/** Decisões do setor (aprovadas, cadastradas no SIG e recusadas), com o parecer interno. Mais recentes primeiro. */
async function baseDeCasos(sb: ReturnType<typeof supabaseAdmin>, menos: string): Promise<CasoBase[]> {
  const { data } = await sb
    .from('cli_solicitacoes')
    .select('id, numero, etapa, tipo, uf, cnae, ramo, limite_solicitado, limite_aprovado, compra_mensal, condicao_aprovada, motivo_recusa, decidida_em')
    .in('etapa', ['aprovada', 'cadastrada_sig', 'recusada'])
    .neq('id', menos)
    .not('decidida_em', 'is', null)
    .order('decidida_em', { ascending: false })
    .limit(500);
  const linhas = data ?? [];
  const ids = linhas.map((l) => txt(l.id));
  const pareceres = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data: p } = await sb.from('cli_pareceres').select('solicitacao_id, texto').in('solicitacao_id', ids.slice(i, i + 100));
    for (const x of p ?? []) pareceres.set(txt(x.solicitacao_id), txt(x.texto));
  }
  return linhas.map((l) => ({
    numero: Number(l.numero),
    decisao: l.etapa === 'recusada' ? 'recusada' : 'aprovada',
    tipo: l.tipo as 'PJ' | 'PF',
    uf: txt(l.uf).toUpperCase(),
    cnae: txt(l.cnae),
    ramo: txt(l.ramo),
    limiteSolicitado: Number(l.limite_solicitado) || 0,
    limiteAprovado: num(l.limite_aprovado),
    compraMensal: num(l.compra_mensal),
    condicao: txt(l.condicao_aprovada),
    motivo: txt(l.motivo_recusa),
    parecer: pareceres.get(txt(l.id)) ?? '',
    decididaEm: txt(l.decidida_em),
  }));
}

/**
 * Cada consulta Serasa em produção é cobrada: reaproveita a última consulta boa do mesmo documento feita nos últimos
 * SERASA_REUSO_DIAS dias (padrão 30), no mesmo ambiente (uat/prod). Reanalisar a mesma solicitação não gera cobrança.
 */
async function serasaComReuso(sb: ReturnType<typeof supabaseAdmin>, pedido: Pedido): Promise<ResultadoFonte> {
  const dias = Number(process.env.SERASA_REUSO_DIAS ?? 30);
  if (dias > 0) {
    const { data: sols } = await sb.from('cli_solicitacoes').select('id').eq('doc', pedido.doc).limit(50);
    const ids = (sols ?? []).map((x) => txt(x.id));
    if (ids.length) {
      const { data: ants } = await sb
        .from('cli_credito_analises')
        .select('criada_em, consultas')
        .in('solicitacao_id', ids)
        .eq('situacao', 'concluida')
        .gte('criada_em', new Date(Date.now() - dias * 86_400_000).toISOString())
        .order('criada_em', { ascending: false })
        .limit(20);
      const marca = `Serasa ${serasaAmbiente()}`;
      for (const a of ants ?? []) {
        const c = ((a.consultas ?? []) as ResultadoFonte[]).find((x) => x.fonte === 'serasa' && x.ok && !x.naoSeAplica && x.ambiente === serasaAmbiente());
        if (c) {
          const quando = new Date(txt(a.criada_em)).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
          return { ...c, bruto: undefined, ms: 0, reaproveitada: `${marca} de ${quando}`, resumo: [`Consulta reaproveitada de ${quando} (sem nova cobrança)`, ...c.resumo.filter((l) => !l.startsWith('Consulta reaproveitada'))] };
        }
      }
    }
  }
  const r = await consultarSerasa(pedido);
  // Só consulta real (com resposta da Serasa) entra no reuso; a fictícia de teste não leva ambiente.
  return r.ok && r.bruto ? { ...r, ambiente: serasaAmbiente() } : r;
}

/** Memória do SIG: clientes já cadastrados com a condição que o setor deu (cli_credito_historico, 0076). */
async function historicoSig(sb: ReturnType<typeof supabaseAdmin>): Promise<ClienteHistorico[]> {
  const { data } = await sb
    .from('cli_credito_historico')
    .select('sig_cod, cnpj, razao, porte, capital_social, abertura, cnae, cnae_descricao, mei, limite, modo_cobranca, prazo, cadastrado_em, maior_atraso_dias')
    .neq('origem', 'sig_ignorado')
    .order('cadastrado_em', { ascending: false })
    .limit(3000);
  const idade = (abertura: string | null, cadastro: string) =>
    abertura ? Math.max(0, Math.floor((Date.parse(cadastro) - Date.parse(abertura)) / (30.44 * 86_400_000))) : null;
  const daTabela: ClienteHistorico[] = (data ?? []).map((c) => ({
    sigCod: Number(c.sig_cod),
    cnpj: txt(c.cnpj),
    razao: txt(c.razao),
    porte: txt(c.porte).toUpperCase(),
    capitalSocial: Number(c.capital_social) || 0,
    // Idade na data do cadastro no SIG (é o que o setor via na hora).
    idadeMeses: idade(c.abertura ? txt(c.abertura) : null, txt(c.cadastrado_em)),
    cnae: txt(c.cnae),
    cnaeDescricao: txt(c.cnae_descricao),
    mei: c.mei === true,
    limite: Number(c.limite) || 0,
    modoCobranca: txt(c.modo_cobranca),
    prazo: txt(c.prazo),
    cadastradoEm: txt(c.cadastrado_em),
    maiorAtrasoDias: num(c.maior_atraso_dias),
  }));
  const naTabela = new Set(daTabela.map((c) => c.sigCod));
  const daCarga: ClienteHistorico[] = CARGA_SIG.filter((c) => !naTabela.has(c.sigCod)).map(({ abertura, ...c }) => ({ ...c, idadeMeses: idade(abertura, c.cadastradoEm) }));
  return [...daTabela, ...daCarga];
}

/** Código do vendedor no SIG: o que o setor usou na última aprovação de outra solicitação do mesmo vendedor. */
async function vendedorSig(sb: ReturnType<typeof supabaseAdmin>, vendedorId: string): Promise<number | null> {
  const { data } = await sb
    .from('cli_solicitacoes')
    .select('sig_vendedor')
    .eq('vendedor_id', vendedorId)
    .not('sig_vendedor', 'is', null)
    .order('decidida_em', { ascending: false })
    .limit(1);
  return num(data?.[0]?.sig_vendedor);
}

export async function analisarCredito(solicitacaoId: string, origem: 'automatica' | 'manual', pedidaPor?: string): Promise<ResultadoAgente> {
  const sb = supabaseAdmin();
  const cfg = await lerConfig(sb);
  if (cfg.modo === 'desligado' && origem === 'automatica') return { ok: false, mensagem: 'Agente desligado.' };

  const { data: s, error } = await sb.from('cli_solicitacoes').select('*').eq('id', solicitacaoId).maybeSingle();
  if (error || !s) return { ok: false, mensagem: 'Solicitação não encontrada.' };
  // No Fiscal (0078) a análise já roda; aprovar sozinho só depois que o Fiscal liberar (etapa recebida).
  if (!['fiscal', 'recebida', 'em_analise', 'aguardando_documentos'].includes(txt(s.etapa))) return { ok: false, mensagem: 'Só solicitação em aberto é analisada.' };

  // Análise presa (servidor caiu no meio) há mais de 5 minutos vira erro, para não travar a próxima.
  await sb.from('cli_credito_analises').update({ situacao: 'erro', erro: 'Interrompida.', concluida_em: new Date().toISOString() })
    .eq('solicitacao_id', solicitacaoId).eq('situacao', 'rodando').lt('criada_em', new Date(Date.now() - 5 * 60_000).toISOString());
  const ins = await sb.from('cli_credito_analises').insert({ solicitacao_id: solicitacaoId, origem, pedida_por: pedidaPor ?? null }).select('id').single();
  if (ins.error) return { ok: false, mensagem: /duplicate|unique/i.test(ins.error.message) ? 'Já há uma análise rodando para esta solicitação.' : ins.error.message };
  const analiseId = txt(ins.data.id);

  try {
    const tipo = s.tipo as 'PJ' | 'PF';
    const pedido: Pedido = { tipo, doc: txt(s.doc), razao: txt(s.razao), uf: txt(s.uf).toUpperCase(), inscricaoEstadual: txt(s.inscricao_estadual) };
    const limiteSolicitado = Number(s.limite_solicitado) || 0;
    const compraMensal = num(s.compra_mensal);

    const [consultas, docs, regrasL, casosBase, vendSig, rede, historico] = await Promise.all([
      Promise.all([consultarReceita(pedido), consultarSintegra(pedido), serasaComReuso(sb, pedido), consultarSig(pedido)]),
      fatoresDocumentos(sb, solicitacaoId, tipo),
      sb.from('cli_credito_regras').select('*'),
      baseDeCasos(sb, solicitacaoId),
      vendedorSig(sb, txt(s.vendedor_id)),
      tipo === 'PJ' ? grupoPorRaiz(sb, pedido.doc).catch(() => null) : Promise.resolve(null),
      historicoSig(sb).catch(() => [] as ClienteHistorico[]),
    ]);
    const fatores: Fatores = Object.assign(
      { 'pedido.limite_solicitado': limiteSolicitado, 'pedido.compra_mensal': compraMensal },
      docs,
      ...consultas.map((c: ResultadoFonte) => c.fatores),
    );
    const memoria = tipo === 'PJ'
      ? perfilHistorico({
          cnpj: pedido.doc,
          cnae: txt(fatores['receita.cnae'] ?? s.cnae),
          porte: txt(fatores['receita.porte']).toUpperCase(),
          idadeMeses: num(fatores['receita.idade_meses']),
          capitalSocial: num(fatores['receita.capital_social']),
          mei: fatores['receita.mei'] === 'sim',
          limiteSolicitado,
        }, historico)
      : null;
    Object.assign(fatores, fatoresHistorico(memoria, limiteSolicitado));
    const regras = avaliarRegras((regrasL.data ?? []).map(regraDe), fatores, tipo);
    const cnae = txt(fatores['receita.cnae'] ?? s.cnae);
    const casos = casosSemelhantes({ tipo, uf: pedido.uf, cnae, ramo: txt(s.ramo), limiteSolicitado, compraMensal }, casosBase);

    const entrada: EntradaIa = {
      codigo: `CAD-${String(s.numero).padStart(4, '0')}`,
      tipo,
      razao: pedido.razao,
      uf: pedido.uf,
      limiteSolicitado,
      condicaoSolicitada: txt(s.condicao_solicitada),
      compraMensal,
      observacoes: txt(s.observacoes),
      ramo: txt(s.ramo),
      fatores,
      consultas,
      regras,
      casos,
      memoria,
      alcada: cfg.alcada,
    };
    let ia: Awaited<ReturnType<typeof parecerIa>> | ReturnType<typeof parecerSemIa>;
    try {
      ia = iaConfigurada() ? await parecerIa(entrada) : parecerSemIa(entrada, 'IA não configurada');
    } catch (e) {
      ia = parecerSemIa(entrada, `a IA falhou: ${e instanceof Error ? e.message : String(e)}`);
    }

    // Primeira liberação: o limite não passa do usual dos semelhantes (nem a IA nem o pedido puxam para cima).
    const teto = tetoSemelhantes(memoria, fatores['sig.ja_cliente']);
    if (teto !== null && ia.limite > teto)
      ia = { ...ia, limite: teto, parecer: `${ia.parecer}\n\nPrimeira liberação: limite ajustado para ${moeda(teto)}, o limite alto usual de clientes semelhantes.` };

    const fontesOk = consultas.filter((c) => c.ok).map((c) => c.fonte as string);
    const final = decidir({ regras, ia, limiteSolicitado, cfg, fontesOk, etapa: txt(s.etapa), vendedorSig: vendSig, grupoRede: !!rede });
    // Tipo de contribuinte: o que o Fiscal respondeu (0078); sem resposta, a sugestão pela inscrição estadual.
    const contrib = txt(s.fiscal_contribuinte) ? { tipo: txt(s.fiscal_contribuinte), cst: '' } : contribuintePorIE(pedido.inscricaoEstadual);
    const parecer = ia.atividade ? `${ia.parecer}\n\nAtividade sugerida para o SIG: ${ia.atividade}.` : ia.parecer;
    const encaminhamento = final.automatica ? 'Aprovada automaticamente.' : final.motivos.join(' · ');

    await sb.from('cli_credito_analises').update({
      situacao: 'concluida',
      concluida_em: new Date().toISOString(),
      consultas,
      fatores,
      regras,
      casos,
      recomendacao: final.recomendacao,
      limite_sugerido: final.limite,
      condicao_sugerida: final.condicao,
      confianca: Math.round(final.confianca * 100) / 100,
      parecer,
      encaminhamento,
      modelo: ia.modelo,
    }).eq('id', analiseId);

    if (final.automatica) {
      const { data: aprovou, error: e2 } = await sb.rpc('_cli_agente_aprovar', {
        p_id: solicitacaoId,
        p_analise: analiseId,
        p_limite: final.limite,
        p_condicao: final.condicao,
        p_parecer: `[Agente de crédito] ${parecer}`,
        p_modo: cfg.modoCobranca,
        p_prazo: cfg.prazoPagamento,
        p_vendedor: vendSig,
        p_ficha: { atividade: ia.atividade, tipo_contribuinte: contrib.tipo, cst: contrib.cst, grupo_clientes: FIXOS_SIG.grupoClientes },
      });
      if (!e2 && aprovou === true) return { ok: true, analiseId, mensagem: `Aprovada automaticamente com limite de ${moeda(final.limite)}.` };
      const motivo = e2 ? e2.message : 'a solicitação mudou de etapa durante a análise';
      await sb.from('cli_credito_analises').update({ encaminhamento: `Não aprovou sozinho: ${motivo}` }).eq('id', analiseId);
    }
    // Histórico: só o encaminhamento, sem números nem parecer (o vendedor também lê o histórico).
    await sb.rpc('_cli_agente_registrar', { p_id: solicitacaoId, p_detalhe: 'Análise de crédito concluída. Segue para o setor de cadastro.' });
    return { ok: true, analiseId, mensagem: `Análise concluída: ${NOME_RECOMENDACAO[final.recomendacao]}.` };
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    await sb.from('cli_credito_analises').update({ situacao: 'erro', erro, concluida_em: new Date().toISOString() }).eq('id', analiseId);
    return { ok: false, analiseId, mensagem: `A análise falhou: ${erro}` };
  }
}
