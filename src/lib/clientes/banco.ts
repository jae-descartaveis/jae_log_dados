import 'server-only';
import { supabaseServidor } from '@/lib/supabase/servidor';
import type { Arquivo, DocumentoAdicional, DocumentoExigido, Entrega, EstadoDocumento, Etapa, EventoHistorico, FichaSig, Motivo, Perfil, Pessoa, Referencia, Solicitacao, Telefone } from './tipos';
import { lerObrigatorios, type CampoObrigatorio } from './obrigatorios';

/**
 * Leitura das tabelas cli_ com a sessão de quem está logado: o RLS do banco decide o que cada perfil vê
 * (vendedor só as próprias; cadastro e consulta todas; parecer interno nunca para o vendedor).
 */

type Linha = Record<string, unknown>;
const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function erro(e: { message: string } | null, oque: string) {
  if (e) throw new Error(`Não foi possível ler ${oque}: ${e.message}`);
}

export interface Base {
  pessoas: Pessoa[];
  documentos: DocumentoExigido[];
  diasAlerta: number;
  emailsCadastro: string;
  /** Campos da Nova solicitação marcados como obrigatórios nos Parâmetros (0068). */
  camposObrigatorios: CampoObrigatorio[];
}

/** Pessoas do módulo, lista de documentos e configuração. */
export async function carregarBase(): Promise<Base> {
  const sb = await supabaseServidor();
  const [p, d, c] = await Promise.all([
    sb.rpc('cli_pessoas'),
    sb.from('cli_documentos_exigidos').select('*').order('tipo').order('ordem').order('nome'),
    sb.from('cli_config').select('chave, valor'),
  ]);
  erro(p.error, 'as pessoas do sistema');
  erro(d.error, 'a lista de documentos');
  erro(c.error, 'a configuração');
  const cfg = new Map((c.data ?? []).map((l) => [l.chave as string, l.valor as string]));
  const dias = Number(cfg.get('dias_alerta_parada'));
  return {
    pessoas: ((p.data ?? []) as Linha[]).map((l) => ({ id: txt(l.id), nome: txt(l.nome), perfil: l.perfil as Perfil })),
    documentos: ((d.data ?? []) as Linha[]).map((l) => ({ id: Number(l.id), tipo: l.tipo as 'PJ' | 'PF', nome: txt(l.nome), ordem: Number(l.ordem), ativo: l.ativo === true, obrigatorio: l.obrigatorio === true })),
    diasAlerta: Number.isFinite(dias) && dias > 0 ? dias : 2,
    emailsCadastro: cfg.get('emails_cadastro') ?? '',
    camposObrigatorios: lerObrigatorios(cfg.get('campos_obrigatorios')),
  };
}

export function montar(l: Linha, nomes: Map<string, string>): Solicitacao {
  const nome = (id: unknown) => (id ? (nomes.get(String(id)) ?? 'Usuário sem acesso') : '');
  return {
    id: txt(l.id),
    numero: Number(l.numero),
    etapa: l.etapa as Etapa,
    vendedorId: txt(l.vendedor_id),
    vendedor: nome(l.vendedor_id),
    tipo: l.tipo as 'PJ' | 'PF',
    doc: txt(l.doc),
    razao: txt(l.razao),
    fantasia: txt(l.fantasia),
    cidade: txt(l.cidade),
    contato: txt(l.contato),
    telefone: txt(l.telefone),
    emailCliente: txt(l.email_cliente),
    ramo: txt(l.ramo),
    limiteSolicitado: Number(l.limite_solicitado),
    condicaoSolicitada: txt(l.condicao_solicitada),
    compraMensal: num(l.compra_mensal),
    observacoes: txt(l.observacoes),
    responsavelId: l.responsavel_id ? txt(l.responsavel_id) : null,
    responsavel: nome(l.responsavel_id),
    pendencia: txt(l.pendencia),
    limiteAprovado: num(l.limite_aprovado),
    condicaoAprovada: txt(l.condicao_aprovada),
    sigModoCobranca: txt(l.sig_modo_cobranca),
    sigPrazoPagamento: txt(l.sig_prazo_pagamento),
    sigVendedor: num(l.sig_vendedor),
    sigFicha: (l.sig_ficha && typeof l.sig_ficha === 'object' ? l.sig_ficha : {}) as FichaSig,
    motivoRecusa: txt(l.motivo_recusa),
    decididaEm: l.decidida_em ? txt(l.decidida_em) : null,
    decididaPor: nome(l.decidida_por),
    codigoSig: txt(l.codigo_sig),
    cadastradaEm: l.cadastrada_em ? txt(l.cadastrada_em) : null,
    criadaEm: txt(l.criada_em),
    atualizadaEm: txt(l.atualizada_em),
    fundacao: txt(l.fundacao).slice(0, 10),
    inscricaoEstadual: txt(l.inscricao_estadual),
    inscricaoMunicipal: txt(l.inscricao_municipal),
    emailNfe: txt(l.email_nfe),
    cep: txt(l.cep),
    logradouro: txt(l.logradouro),
    enderecoNumero: txt(l.endereco_numero),
    complemento: txt(l.complemento),
    bairro: txt(l.bairro),
    uf: txt(l.uf),
    whatsapp: txt(l.whatsapp),
    cnae: txt(l.cnae),
    situacaoReceita: txt(l.situacao_receita),
    cadastroAutomatico: l.cadastro_automatico === true,
    motivo: (l.motivo as Motivo) || 'novo',
    codigoSigAnterior: txt(l.codigo_sig_anterior),
    vendedorSigAnterior: txt(l.vendedor_sig_anterior),
    telefones: Array.isArray(l.telefones) ? (l.telefones as Telefone[]) : [],
    referencias: Array.isArray(l.referencias) ? (l.referencias as Referencia[]) : [],
    entrega: l.entrega && typeof l.entrega === 'object' ? (l.entrega as Entrega) : null,
    modoSolicitado: txt(l.modo_solicitado),
    prazoSolicitado: txt(l.prazo_solicitado),
    dadosReceita: l.dados_receita === true,
    fiscalPessoa: txt(l.fiscal_pessoa),
    fiscalContribuinte: txt(l.fiscal_contribuinte),
    fiscalEm: l.fiscal_em ? txt(l.fiscal_em) : null,
    fiscalPor: l.fiscal_por ? (nomes.get(String(l.fiscal_por)) ?? '') : '',
    compiladaEm: l.compilada_em ? txt(l.compilada_em) : null,
    resumo: txt(l.resumo),
  };
}

const nomesDe = (pessoas: Pessoa[]) => new Map(pessoas.map((p) => [p.id, p.nome]));

/** Todas as solicitações que o usuário pode ver, mais recentes primeiro. */
export async function listarSolicitacoes(pessoas: Pessoa[]): Promise<Solicitacao[]> {
  const sb = await supabaseServidor();
  const nomes = nomesDe(pessoas);
  const todas: Solicitacao[] = [];
  // Em páginas de 1000 (limite padrão do Supabase por consulta).
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from('cli_solicitacoes').select('*').order('criada_em', { ascending: false }).range(de, de + 999);
    erro(error, 'as solicitações');
    todas.push(...((data ?? []) as Linha[]).map((l) => montar(l, nomes)));
    if (!data || data.length < 1000) break;
  }
  return todas;
}

export interface Detalhe {
  solicitacao: Solicitacao;
  /** Só cadastro e consulta recebem (RLS); para o vendedor vem sempre vazio. */
  parecer: string;
  estados: Record<string, EstadoDocumento>;
  arquivos: Arquivo[];
  historico: EventoHistorico[];
  /** Documentos incluídos nesta solicitação (fora da lista exigida), na ordem em que entraram. */
  adicionais: DocumentoAdicional[];
}

/** Uma solicitação com documentos, arquivos e histórico. null se não existe ou o usuário não pode ver. */
export async function carregarDetalhe(id: string, pessoas: Pessoa[]): Promise<Detalhe | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const sb = await supabaseServidor();
  const [s, p, d, a, h, x] = await Promise.all([
    sb.from('cli_solicitacoes').select('*').eq('id', id).maybeSingle(),
    sb.from('cli_pareceres').select('texto').eq('solicitacao_id', id).maybeSingle(),
    sb.from('cli_solicitacao_documentos').select('nome, estado').eq('solicitacao_id', id),
    sb.from('cli_arquivos').select('*').eq('solicitacao_id', id).order('enviado_em'),
    sb.from('cli_historico').select('*').eq('solicitacao_id', id).order('em', { ascending: false }).order('id', { ascending: false }),
    sb.from('cli_documentos_adicionais').select('nome, incluido_por_nome').eq('solicitacao_id', id).order('incluido_em'),
  ]);
  erro(s.error, 'a solicitação');
  if (!s.data) return null;
  erro(d.error, 'os documentos');
  erro(a.error, 'os arquivos');
  erro(h.error, 'o histórico');
  erro(x.error, 'os documentos incluídos');
  return {
    solicitacao: montar(s.data as Linha, nomesDe(pessoas)),
    parecer: p.error ? '' : txt(p.data?.texto),
    estados: Object.fromEntries(((d.data ?? []) as Linha[]).map((l) => [txt(l.nome), l.estado as EstadoDocumento])),
    arquivos: ((a.data ?? []) as Linha[]).map((l) => ({
      id: txt(l.id),
      documento: txt(l.documento),
      nome: txt(l.nome),
      caminho: txt(l.caminho),
      tamanho: Number(l.tamanho),
      enviadoPor: txt(l.enviado_por_nome),
      enviadoEm: txt(l.enviado_em),
    })),
    historico: ((h.data ?? []) as Linha[]).map((l) => ({
      id: Number(l.id),
      autor: txt(l.autor_nome),
      perfil: l.perfil as Perfil | 'fiscal',
      evento: txt(l.evento),
      detalhe: txt(l.detalhe),
      em: txt(l.em),
    })),
    adicionais: ((x.data ?? []) as Linha[]).map((l) => ({ nome: txt(l.nome), incluidoPor: txt(l.incluido_por_nome) })),
  };
}
