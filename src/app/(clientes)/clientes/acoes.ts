'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { camposEmBranco, lerObrigatorios } from '@/lib/clientes/obrigatorios';
import { BUCKET, type Entrega, type EstadoDocumento, type FichaSig, type Motivo, type Referencia, type Telefone } from '@/lib/clientes/tipos';
import { supabaseAdmin, supabaseServidor, usuarioArquivoClientes, usuarioClientes } from '@/lib/supabase/servidor';
import { clienteNoSig, comLimite, consultarCep, consultarCnpj, type ClienteSig, type DadosReceita } from '@/lib/clientes/consultas';

/**
 * Ações do Cadastro de Clientes. Cada uma chama a função do banco (cli_*), que confere perfil, etapa e dados,
 * grava o histórico e enfileira o aviso por e-mail. Erro de regra volta do banco já em português.
 */

export type Resposta = { ok: true; mensagem?: string; id?: string } | { ok: false; erro: string };

const SEM_ACESSO: Resposta = { ok: false, erro: 'Seu usuário não tem acesso ao Cadastro de Clientes.' };
const falha = (e: unknown): Resposta => ({ ok: false, erro: e instanceof Error ? e.message : 'Erro inesperado.' });

async function chamar(fn: string, args: Record<string, unknown>): Promise<Resposta> {
  if (!(await usuarioClientes())) return SEM_ACESSO;
  const { data, error } = await (await supabaseServidor()).rpc(fn, args);
  if (error) return { ok: false, erro: error.message };
  revalidatePath('/clientes', 'layout');
  return { ok: true, id: typeof data === 'string' ? data : undefined };
}

export interface DadosNova {
  tipo: 'PJ' | 'PF';
  doc: string;
  razao: string;
  fantasia: string;
  cidade: string;
  ramo: string;
  contato: string;
  telefone: string;
  email_cliente: string;
  limite_solicitado: number;
  compra_mensal: number | null;
  condicao_solicitada: string;
  observacoes: string;
  /** Só o cadastro, ao abrir em nome de um vendedor. */
  vendedor_id: string;
  /** Títulos de documentos incluídos nesta solicitação, fora da lista exigida (0058). */
  documentos: string[];
  // Campos da tela Clientes 1/11 do SIG (0059).
  fundacao: string;
  inscricao_estadual: string;
  inscricao_municipal: string;
  email_nfe: string;
  cep: string;
  logradouro: string;
  endereco_numero: string;
  complemento: string;
  bairro: string;
  uf: string;
  whatsapp: string;
  cnae: string;
  situacao_receita: string;
  // Ficha de 17/12/2026 (0078).
  telefones: Telefone[];
  referencias: Referencia[];
  entrega: Entrega | null;
  modo_solicitado: string;
  prazo_solicitado: string;
  /** novo; atualizacao/recriacao quando o CNPJ/CPF já é cliente no SIG (a vendedora escolheu no aviso). */
  motivo: Motivo;
  codigo_sig_anterior: string;
  vendedor_sig_anterior: string;
  /** Os dados principais vieram da busca na Receita (travados na tela). */
  dados_receita: boolean;
}

/** Resposta da criação: `sig` vem quando o cliente já está no SIG e a vendedora ainda não escolheu atualizar ou recriar. */
export type RespostaCriar = Resposta | { ok: false; erro: string; sig: ClienteSig };

/**
 * Nova solicitação, botão "Buscar na Receita": dados públicos do CNPJ e se ele já é cliente no SIG2000.
 * O SIG é opcional: se não responder, a busca na Receita vale do mesmo jeito.
 */
export async function buscarCnpj(
  cnpj: string,
): Promise<{ ok: true; dados: DadosReceita; sig: ClienteSig | null } | { ok: false; erro: string; sig: ClienteSig | null }> {
  if (!(await usuarioClientes())) return { ok: false, erro: 'Seu usuário não tem acesso ao Cadastro de Clientes.', sig: null };
  const [receita, sig] = await Promise.all([consultarCnpj(cnpj), comLimite(clienteNoSig(cnpj), 8_000).catch(() => null)]);
  return receita.ok ? { ok: true, dados: receita.dados, sig } : { ok: false, erro: receita.erro, sig };
}

/** Pessoa física: só confere se o CPF já é cliente no SIG. */
export async function buscarCpfNoSig(cpf: string): Promise<ClienteSig | null> {
  if (!(await usuarioClientes())) return null;
  return comLimite(clienteNoSig(cpf), 8_000).catch(() => null);
}

/**
 * Conferir a inscrição estadual no Sintegra (CCC das Sefaz, pelo CNPJá; a mesma consulta do agente de crédito, com
 * resposta guardada por 30 dias para não gastar consulta do plano). Só para empresa (CNPJ).
 */
export async function conferirIE(cnpj: string, uf: string, ie: string): Promise<{ tom: 'ok' | 'aviso' | 'erro'; texto: string }> {
  if (!(await usuarioClientes())) return { tom: 'erro', texto: 'Seu usuário não tem acesso ao Cadastro de Clientes.' };
  const doc = cnpj.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (doc.length !== 14) return { tom: 'erro', texto: 'Digite o CNPJ completo antes de conferir a inscrição.' };
  const { consultarSintegra, sintegraConfigurado } = await import('@/lib/clientes/credito/fontes');
  if (!sintegraConfigurado()) return { tom: 'erro', texto: 'A consulta ao Sintegra não está configurada no servidor.' };
  const isento = /isent/i.test(ie);
  const r = await consultarSintegra({ tipo: 'PJ', doc, razao: '', uf: uf.trim().toUpperCase(), inscricaoEstadual: isento ? '' : ie });
  if (!r.ok) return { tom: 'erro', texto: `O Sintegra não respondeu agora: ${r.erro}` };
  const confere = r.fatores['sintegra.ie_confere'];
  const situacao = r.fatores['sintegra.situacao'];
  const resumo = r.resumo.join(' · ');
  if (situacao === 'sem_ie')
    return { tom: isento ? 'ok' : 'aviso', texto: `Sem inscrição estadual no Sintegra${uf ? ` em ${uf.toUpperCase()}` : ''}. ${isento ? 'Confere com ISENTO.' : 'Confira a inscrição digitada.'}` };
  if (isento) return { tom: 'aviso', texto: `O Sintegra tem inscrição para este CNPJ; não é ISENTO. ${resumo}` };
  if (confere === 'sim') return { tom: situacao === 'habilitada' ? 'ok' : 'aviso', texto: `Inscrição confere com o Sintegra. ${resumo}` };
  if (confere === 'nao') return { tom: 'aviso', texto: `A inscrição digitada não bate com o Sintegra. ${resumo}` };
  return { tom: 'aviso', texto: `Digite a inscrição para conferir. No Sintegra: ${resumo}` };
}

export async function buscarCep(cep: string) {
  if (!(await usuarioClientes())) return { ok: false as const, erro: 'Seu usuário não tem acesso ao Cadastro de Clientes.' };
  return consultarCep(cep);
}

export async function criarSolicitacao(dados: DadosNova): Promise<RespostaCriar> {
  try {
    // Já é cliente no SIG (pedido de 17/12/2026): a vendedora escolhe atualizar ou recriar antes de enviar. Se o SIG não
    // responder, segue (a busca na tela já avisa quando acha).
    if (dados.motivo === 'novo' && (await usuarioClientes())) {
      const sig = await comLimite(clienteNoSig(dados.doc), 8_000).catch(() => null);
      if (sig) return { ok: false, erro: 'Este cliente já está no SIG.', sig };
    }
    // Campos marcados como obrigatórios nos Parâmetros (0068): confere aqui também, não só na tela.
    const { data: cfg } = await (await supabaseServidor()).from('cli_config').select('valor').eq('chave', 'campos_obrigatorios').maybeSingle();
    const faltam = camposEmBranco(lerObrigatorios(cfg ? (cfg.valor as string) : undefined), dados);
    if (faltam.length) return { ok: false, erro: `Preencha: ${faltam.join(', ')}.` };
    const r = await chamar('cli_criar_solicitacao', { p: dados });
    // Agente de crédito (0071): analisa logo depois de responder à vendedora, sem atrasar o envio dos anexos.
    // A análise relê a solicitação; os documentos enviados em seguida entram numa nova análise ("Analisar de novo").
    if (r.ok && r.id && process.env.SUPABASE_SECRET_KEY) {
      const id = r.id;
      after(async () => {
        await new Promise((ok) => setTimeout(ok, 20_000)); // dá tempo de os anexos subirem
        const { analisarCredito } = await import('@/lib/clientes/credito/agente');
        await analisarCredito(id, 'automatica').catch(() => undefined);
      });
    }
    return r;
  } catch (e) {
    return falha(e);
  }
}

export type TipoAcao =
  | { tipo: 'iniciar' }
  | { tipo: 'assumir' }
  | { tipo: 'pedir'; texto: string; novos?: string[] }
  | { tipo: 'responder'; texto: string }
  | { tipo: 'aprovar'; limite: number; condicao: string; parecer: string; modo: string; prazo: string; vendedor: number | null; ficha: FichaSig }
  | { tipo: 'recusar'; texto: string }
  | { tipo: 'cadastrado'; codigoSig: string }
  | { tipo: 'reabrir'; texto: string }
  | { tipo: 'comentar'; texto: string }
  | { tipo: 'documento'; nome: string; estado: EstadoDocumento }
  | { tipo: 'incluirDoc'; nome: string }
  | { tipo: 'removerDoc'; nome: string }
  | { tipo: 'editar'; dados: Partial<DadosNova> };

export async function executarAcao(id: string, a: TipoAcao): Promise<Resposta> {
  try {
    const p_id = id;
    switch (a.tipo) {
      case 'iniciar':
        return await chamar('cli_iniciar_analise', { p_id });
      case 'assumir':
        return await chamar('cli_assumir', { p_id });
      case 'pedir':
        return await chamar('cli_pedir_documentos', { p_id, p_texto: a.texto, p_novos: a.novos ?? [] });
      case 'responder':
        return await chamar('cli_responder_pendencia', { p_id, p_texto: a.texto });
      case 'aprovar':
        return await chamar('cli_aprovar', {
          p_id,
          p_limite: a.limite,
          p_condicao: a.condicao,
          p_parecer: a.parecer,
          p_modo: a.modo,
          p_prazo: a.prazo,
          p_vendedor: a.vendedor,
          p_ficha: a.ficha,
        });
      case 'recusar':
        return await chamar('cli_recusar', { p_id, p_motivo: a.texto });
      case 'cadastrado':
        return await chamar('cli_marcar_cadastrado', { p_id, p_codigo_sig: a.codigoSig });
      case 'reabrir':
        return await chamar('cli_reabrir', { p_id, p_motivo: a.texto });
      case 'comentar':
        return await chamar('cli_comentar', { p_id, p_texto: a.texto });
      case 'documento':
        return await chamar('cli_marcar_documento', { p_id, p_nome: a.nome, p_estado: a.estado });
      case 'incluirDoc':
        return await chamar('cli_incluir_documento', { p_id, p_nome: a.nome });
      case 'removerDoc':
        return await chamar('cli_remover_documento', { p_id, p_nome: a.nome });
      case 'editar':
        return await chamar('cli_editar_dados', { p_id, p: a.dados });
    }
  } catch (e) {
    return falha(e);
  }
}

/**
 * Endereço temporário (2 min) para abrir um arquivo. O bucket é privado; o Storage libera para cadastro e
 * administradores, e para a consulta só enquanto a solicitação está em andamento (0062).
 */
export async function abrirArquivo(caminho: string): Promise<{ ok: true; url: string } | { ok: false; erro: string }> {
  try {
    if (!(await usuarioClientes()) && !(await usuarioArquivoClientes())) return SEM_ACESSO as { ok: false; erro: string };
    const { data, error } = await (await supabaseServidor()).storage.from(BUCKET).createSignedUrl(caminho, 120);
    if (error || !data)
      return { ok: false, erro: 'Não foi possível abrir o arquivo. Documento de solicitação concluída só o setor de cadastro e os administradores abrem; o que passou do prazo de guarda já foi descartado.' };
    return { ok: true, url: data.signedUrl };
  } catch (e) {
    return falha(e) as { ok: false; erro: string };
  }
}

// ---------- Parâmetros (só o perfil Cadastro; o RLS do banco confere) ----------

async function exigirCadastro(): Promise<Resposta | null> {
  const u = await usuarioClientes();
  if (!u) return SEM_ACESSO;
  if (u.papel !== 'admin') return { ok: false, erro: 'Só o setor de cadastro altera os parâmetros.' };
  return null;
}

/** Grava a linha e confere que o banco aceitou (o RLS recusa sem erro, só não grava). */
async function gravou(r: { error: { message: string } | null; data: unknown[] | null }, mensagem: string): Promise<Resposta> {
  if (r.error) return { ok: false, erro: /duplicate|unique/i.test(r.error.message) ? 'Esse documento já está na lista.' : r.error.message };
  if (!r.data?.length) return { ok: false, erro: 'Nada foi gravado. Confira se o seu perfil é Cadastro.' };
  revalidatePath('/clientes', 'layout');
  return { ok: true, mensagem };
}

export async function adicionarDocumento(tipo: 'PJ' | 'PF', nome: string): Promise<Resposta> {
  try {
    const neg = await exigirCadastro();
    if (neg) return neg;
    const n = nome.trim().replace(/\s+/g, ' ');
    if (n.length < 2 || n.length > 80) return { ok: false, erro: 'O nome do documento deve ter de 2 a 80 caracteres.' };
    if (n.toLowerCase() === 'outros documentos') return { ok: false, erro: '"Outros documentos" já existe em toda solicitação.' };
    const sb = await supabaseServidor();
    const { data: ult } = await sb.from('cli_documentos_exigidos').select('ordem').eq('tipo', tipo).order('ordem', { ascending: false }).limit(1);
    const ordem = (Number(ult?.[0]?.ordem) || 0) + 1;
    return gravou(await sb.from('cli_documentos_exigidos').insert({ tipo, nome: n, ordem }).select('id'), `Documento "${n}" incluído.`);
  } catch (e) {
    return falha(e);
  }
}

export async function alterarDocumento(id: number, campos: { nome?: string; ativo?: boolean; ordem?: number; obrigatorio?: boolean }): Promise<Resposta> {
  try {
    const neg = await exigirCadastro();
    if (neg) return neg;
    const c: Record<string, unknown> = {};
    if (campos.nome !== undefined) {
      const n = campos.nome.trim().replace(/\s+/g, ' ');
      if (n.length < 2 || n.length > 80) return { ok: false, erro: 'O nome do documento deve ter de 2 a 80 caracteres.' };
      c.nome = n;
    }
    if (campos.ativo !== undefined) c.ativo = campos.ativo;
    if (campos.ordem !== undefined) c.ordem = campos.ordem;
    if (campos.obrigatorio !== undefined) c.obrigatorio = campos.obrigatorio;
    const sb = await supabaseServidor();
    return gravou(await sb.from('cli_documentos_exigidos').update(c).eq('id', id).select('id'), 'Lista de documentos atualizada.');
  } catch (e) {
    return falha(e);
  }
}

/** Campos obrigatórios da Nova solicitação (0068). Só o perfil Cadastro. */
export async function salvarObrigatorios(campos: string[]): Promise<Resposta> {
  try {
    const neg = await exigirCadastro();
    if (neg) return neg;
    const lista = lerObrigatorios(campos.join(','));
    const sb = await supabaseServidor();
    return gravou(await sb.from('cli_config').update({ valor: lista.join(',') }).eq('chave', 'campos_obrigatorios').select('chave'), 'Campos obrigatórios salvos.');
  } catch (e) {
    return falha(e);
  }
}

export async function salvarConfig(diasAlerta: number, emailsCadastro: string): Promise<Resposta> {
  try {
    const neg = await exigirCadastro();
    if (neg) return neg;
    if (!Number.isInteger(diasAlerta) || diasAlerta < 1 || diasAlerta > 60) return { ok: false, erro: 'Dias para parada: de 1 a 60.' };
    const emails = emailsCadastro
      .split(/[,;\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const invalido = emails.find((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
    if (invalido) return { ok: false, erro: `E-mail inválido: ${invalido}` };
    const sb = await supabaseServidor();
    const r1 = await sb.from('cli_config').update({ valor: String(diasAlerta) }).eq('chave', 'dias_alerta_parada').select('chave');
    if (r1.error || !r1.data?.length) return gravou(r1, '');
    return gravou(await sb.from('cli_config').update({ valor: emails.join(', ') }).eq('chave', 'emails_cadastro').select('chave'), 'Parâmetros salvos.');
  } catch (e) {
    return falha(e);
  }
}

/**
 * "Preencher no SIG": link jae-sig://preencher/<senha> que abre o robô instalado neste computador
 * (docs/clientes/ROBO_SIG.md). Só o perfil Cadastro, só solicitação aprovada. A senha vale 15 minutos.
 */
export async function linkRoboSig(id: string): Promise<{ ok: true; url: string } | { ok: false; erro: string }> {
  try {
    const u = await usuarioClientes();
    if (!u || u.papel !== 'admin') return { ok: false, erro: 'Só o perfil Cadastro aciona o robô do SIG.' };
    const { data, error } = await (await supabaseServidor()).from('cli_solicitacoes').select('etapa').eq('id', id).maybeSingle();
    if (error || !data) return { ok: false, erro: 'Solicitação não encontrada.' };
    if (data.etapa !== 'aprovada') return { ok: false, erro: 'Só solicitação aprovada vai para o SIG.' };
    const { senhaRobo } = await import('@/lib/clientes/roboSig');
    return { ok: true, url: `jae-sig://preencher/${senhaRobo(id, u.id)}` };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Erro inesperado.' };
  }
}


/**
 * Excluir a solicitação (0064): só o perfil Cadastro, com o código CAD-xxxx digitado. O banco apaga tudo e devolve os
 * arquivos; aqui eles saem do Storage. Se o Storage falhar, a limpeza de órfãos da rotina diária tira em 2 dias.
 */
export async function excluirSolicitacao(id: string, confirmacao: string): Promise<Resposta> {
  try {
    const u = await usuarioClientes();
    if (!u || u.papel !== 'admin') return { ok: false, erro: 'Só o perfil Cadastro exclui solicitações.' };
    const { data, error } = await (await supabaseServidor()).rpc('cli_excluir', { p_id: id, p_confirmacao: confirmacao });
    if (error) return { ok: false, erro: error.message };
    const caminhos = ((data ?? []) as string[]).filter(Boolean);
    let resto = '';
    if (caminhos.length) {
      const rem = await supabaseAdmin().storage.from(BUCKET).remove(caminhos);
      if (rem.error) resto = ' Os arquivos saem na limpeza automática em até 2 dias.';
    }
    revalidatePath('/clientes', 'layout');
    return { ok: true, mensagem: `Solicitação excluída.${resto}` };
  } catch (e) {
    return falha(e);
  }
}

// ---------- Agente de crédito (0071) ----------

/** "Analisar com o agente": roda a análise agora (perfil Cadastro). Pode levar até 1 minuto. */
export async function analisarComAgente(id: string): Promise<Resposta> {
  try {
    const u = await usuarioClientes();
    if (!u || u.papel !== 'admin') return { ok: false, erro: 'Só o perfil Cadastro aciona o agente de crédito.' };
    const { analisarCredito } = await import('@/lib/clientes/credito/agente');
    const r = await analisarCredito(id, 'manual', u.id);
    revalidatePath('/clientes', 'layout');
    return r.ok ? { ok: true, mensagem: r.mensagem } : { ok: false, erro: r.mensagem };
  } catch (e) {
    return falha(e);
  }
}

export interface DadosRegra {
  id?: number;
  ordem?: number;
  ativo?: boolean;
  tipo_cliente?: 'PJ' | 'PF' | 'todos';
  nome?: string;
  fator?: string;
  operador?: string;
  valor?: string;
  efeito?: string;
  parametro?: number | null;
  explicacao?: string;
}

export async function salvarRegraAgente(p: DadosRegra): Promise<Resposta> {
  try {
    const neg = await exigirCadastro();
    if (neg) return neg;
    const { error } = await (await supabaseServidor()).rpc('cli_salvar_regra', { p });
    if (error) return { ok: false, erro: error.message };
    revalidatePath('/clientes', 'layout');
    return { ok: true, mensagem: p.id ? 'Regra atualizada.' : 'Regra incluída.' };
  } catch (e) {
    return falha(e);
  }
}

export interface DadosConfigAgente {
  modo: 'desligado' | 'sugestao' | 'automatico';
  alcada: number;
  confiancaMinima: number;
  fontesObrigatorias: string[];
  modoCobranca: string;
  prazoPagamento: string;
}

export async function salvarConfigAgente(c: DadosConfigAgente): Promise<Resposta> {
  try {
    const neg = await exigirCadastro();
    if (neg) return neg;
    if (!['desligado', 'sugestao', 'automatico'].includes(c.modo)) return { ok: false, erro: 'Modo inválido.' };
    if (!Number.isFinite(c.alcada) || c.alcada < 0 || c.alcada > 1e7) return { ok: false, erro: 'Alçada inválida.' };
    if (!(c.confiancaMinima >= 0.5 && c.confiancaMinima <= 1)) return { ok: false, erro: 'Confiança mínima: de 50% a 100%.' };
    if (c.modo === 'automatico' && (!c.modoCobranca.trim() || !c.prazoPagamento.trim()))
      return { ok: false, erro: 'Para o modo automático, escolha o modo de cobrança e o prazo que o agente usa no SIG.' };
    const fontes = c.fontesObrigatorias.filter((f) => ['receita', 'sintegra', 'serasa', 'sig'].includes(f));
    const sb = await supabaseServidor();
    const valores: [string, string][] = [
      ['agente_modo', c.modo],
      ['agente_alcada', String(Math.round(c.alcada * 100) / 100)],
      ['agente_confianca_minima', String(c.confiancaMinima)],
      ['agente_fontes_obrigatorias', fontes.join(',')],
      ['agente_modo_cobranca', c.modoCobranca.trim().toUpperCase()],
      ['agente_prazo_pagamento', c.prazoPagamento.trim()],
    ];
    for (const [chave, valor] of valores) {
      const r = await sb.from('cli_config').update({ valor }).eq('chave', chave).select('chave');
      if (r.error || !r.data?.length) return gravou(r, '');
    }
    revalidatePath('/clientes', 'layout');
    return { ok: true, mensagem: 'Configuração do agente salva.' };
  } catch (e) {
    return falha(e);
  }
}
