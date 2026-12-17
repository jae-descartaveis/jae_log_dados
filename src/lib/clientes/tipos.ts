/**
 * Cadastro de Clientes (11/12/2026): tipos, rótulos e formatação usados nas telas (servidor e navegador).
 * A regra de negócio mora no banco (migração 0054, funções cli_*); aqui fica só o que a tela precisa mostrar.
 * Regras completas em docs/clientes/ESPECIFICACAO.md.
 */
import type { Papel } from '@/lib/supabase/servidor';

/** Perfil dentro do módulo. No portal é o papel no sistema: admin = Cadastro, operador = Vendedor, leitor = Consulta. */
export type Perfil = 'vendedor' | 'cadastro' | 'consulta';
export const perfilDe = (p: Papel): Perfil => (p === 'admin' ? 'cadastro' : p === 'operador' ? 'vendedor' : 'consulta');
export const NOME_PERFIL: Record<Perfil | 'fiscal', string> = { vendedor: 'Vendedor', cadastro: 'Cadastro', consulta: 'Consulta', fiscal: 'Fiscal' };

export type Etapa = 'fiscal' | 'recebida' | 'em_analise' | 'aguardando_documentos' | 'aprovada' | 'cadastrada_sig' | 'recusada';
export const ETAPAS: Etapa[] = ['fiscal', 'recebida', 'em_analise', 'aguardando_documentos', 'aprovada', 'cadastrada_sig', 'recusada'];
export const NOME_ETAPA: Record<Etapa, string> = {
  // 0078: a solicitação nasce no Fiscal; devolvida à vendedora aparece como Retornada.
  fiscal: 'No Fiscal',
  recebida: 'Recebida',
  em_analise: 'Em análise',
  aguardando_documentos: 'Retornada',
  aprovada: 'Aprovada',
  cadastrada_sig: 'Cadastrada no SIG',
  recusada: 'Recusada',
};
/** "Em aberto" = ninguém decidiu ainda. */
export const ABERTAS: Etapa[] = ['fiscal', 'recebida', 'em_analise', 'aguardando_documentos'];
export const emAberto = (e: Etapa) => ABERTAS.includes(e);

export type EstadoDocumento = 'falta' | 'recebido' | 'ok' | 'na';
export const NOME_ESTADO_DOC: Record<EstadoDocumento, string> = { falta: 'Falta', recebido: 'Enviado, a conferir', ok: 'Conferido', na: 'Não se aplica' };

export const OUTROS = 'Outros documentos';
export const EXTENSOES = ['pdf', 'jpg', 'jpeg', 'png', 'heic', 'doc', 'docx', 'xls', 'xlsx'];
export const MAX_MB = 10;
export const BUCKET = 'clientes-documentos';
/** Tipo do arquivo pelo nome (o navegador às vezes não informa, ex.: HEIC do iPhone no Windows). */
export const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
export const extensao = (nome: string) => (nome.match(/\.([A-Za-z0-9]+)$/)?.[1] ?? '').toLowerCase();

/** Problema do arquivo antes de enviar ("" = pode enviar). Mesma regra do banco (cli_registrar_arquivo). */
export function problemaArquivo(a: File): string {
  if (!EXTENSOES.includes(extensao(a.name))) return `"${a.name}": tipo não aceito. Envie PDF, imagem (JPG/PNG), Word ou Excel.`;
  if (!a.size) return `"${a.name}" está vazio.`;
  if (a.size > MAX_MB * 1024 * 1024) return `"${a.name}" tem mais de ${MAX_MB} MB.`;
  return '';
}

export interface Pessoa {
  id: string;
  nome: string;
  perfil: Perfil;
}

/** Uma solicitação como as telas usam (linha de cli_solicitacoes + nomes). */
export interface Solicitacao {
  id: string;
  numero: number;
  etapa: Etapa;
  vendedorId: string;
  vendedor: string;
  tipo: 'PJ' | 'PF';
  doc: string;
  razao: string;
  fantasia: string;
  cidade: string;
  contato: string;
  telefone: string;
  emailCliente: string;
  ramo: string;
  limiteSolicitado: number;
  condicaoSolicitada: string;
  compraMensal: number | null;
  observacoes: string;
  responsavelId: string | null;
  responsavel: string;
  pendencia: string;
  limiteAprovado: number | null;
  condicaoAprovada: string;
  /** Ficha Financeira do SIG, definidos na aprovação (migração 0060). */
  sigModoCobranca: string;
  sigPrazoPagamento: string;
  sigVendedor: number | null;
  /** Demais escolhas da aprovação para o SIG (0069). */
  sigFicha: FichaSig;
  motivoRecusa: string;
  decididaEm: string | null;
  decididaPor: string;
  codigoSig: string;
  cadastradaEm: string | null;
  criadaEm: string;
  atualizadaEm: string;
  // Campos da tela Clientes 1/11 do SIG (migração 0059). Vazios nas solicitações abertas antes.
  fundacao: string; // AAAA-MM-DD
  inscricaoEstadual: string;
  inscricaoMunicipal: string;
  emailNfe: string;
  cep: string;
  logradouro: string;
  enderecoNumero: string;
  complemento: string;
  bairro: string;
  uf: string;
  whatsapp: string;
  cnae: string;
  situacaoReceita: string;
  cadastroAutomatico: boolean;
  // Ficha de 17/12/2026 (0078).
  /** novo; atualizacao ou recriacao = o CNPJ/CPF já era cliente no SIG (código e vendedor de lá). */
  motivo: Motivo;
  codigoSigAnterior: string;
  vendedorSigAnterior: string;
  telefones: Telefone[];
  referencias: Referencia[];
  /** Endereço de entrega (linha da aba Entrega do SIG); null = entrega no endereço principal. */
  entrega: Entrega | null;
  /** Forma (modo de cobrança) e prazo que a vendedora pediu, nas listas do SIG. */
  modoSolicitado: string;
  prazoSolicitado: string;
  /** Endereço e dados principais vieram da Receita (a tela trava a edição). */
  dadosReceita: boolean;
  /** Respostas do Fiscal (Pessoa e Tipo de contribuinte do SIG). */
  fiscalPessoa: string;
  fiscalContribuinte: string;
  fiscalEm: string | null;
  fiscalPor: string;
  /** Compilada (0062; prazo da 0065): 180 dias depois da conclusão arquivos e detalhes viram o resumo abaixo. */
  compiladaEm: string | null;
  resumo: string;
}

/**
 * Regra de guarda (migração 0062; o prazo vale lá, aqui só se mostra). Vale para o portal; o cadastro de verdade fica
 * no SIG.
 */
export const REGRA_GUARDA = [
  '180 dias depois da conclusão (recusa ou entrada no SIG) a solicitação é compilada: os documentos saem e os detalhes (histórico, conferência de documentos) viram um resumo. Ficam os dados do cliente, a decisão, o parecer e o resumo.',
  'Uma solicitação nova do mesmo CNPJ/CPF (ex.: atualização de cadastro) concluída substitui a anterior, que é apagada; a contagem dos 180 dias recomeça na nova. Recusa depois de um cadastro não substitui o cadastro.',
  'Em andamento: nada muda.',
  'Antes do portal nada disso era guardado; o cadastro de verdade continua no SIG.',
];
export const concluida = (e: Etapa) => e === 'recusada' || e === 'cadastrada_sig';

/** Conclusão e data da compilação (ISO). null = em andamento. Mesma conta de cli_guarda (0062). */
export function prazosGuarda(x: Pick<Solicitacao, 'etapa' | 'decididaEm' | 'cadastradaEm' | 'atualizadaEm'>) {
  const c = x.etapa === 'recusada' ? (x.decididaEm ?? x.atualizadaEm) : x.etapa === 'cadastrada_sig' ? (x.cadastradaEm ?? x.atualizadaEm) : null;
  if (!c) return null;
  return { concluidaEm: c, compilarEm: new Date(new Date(c).getTime() + 180 * 86_400_000).toISOString() };
}

/** "Rio de Janeiro/RJ". As solicitações antigas guardavam cidade e estado juntos em `cidade`. */
export const cidadeUf = (x: Pick<Solicitacao, 'cidade' | 'uf'>) => (x.uf && !x.cidade.includes('/') ? `${x.cidade}/${x.uf}` : x.cidade);
/** "20961100" → "20961-100". */
export const fmtCep = (c: string) => (c.length === 8 ? `${c.slice(0, 5)}-${c.slice(5)}` : c);
/** "2016-09-22" → "22/09/2016". */
export const dataCurta = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : d);

export interface Arquivo {
  id: string;
  documento: string;
  nome: string;
  caminho: string;
  tamanho: number;
  enviadoPor: string;
  enviadoEm: string;
}

export interface EventoHistorico {
  id: number;
  autor: string;
  perfil: Perfil | 'fiscal';
  evento: string;
  detalhe: string;
  em: string;
}

export interface DocumentoExigido {
  id: number;
  tipo: 'PJ' | 'PF';
  nome: string;
  ordem: number;
  ativo: boolean;
  /** Marcado nos Parâmetros (0068): a solicitação só é enviada com pelo menos um arquivo nele. */
  obrigatorio: boolean;
}

/** Documento incluído na própria solicitação (vendedor ao abrir; cadastro depois). Migração 0058. */
export interface DocumentoAdicional {
  nome: string;
  incluidoPor: string;
}

/** O vendedor anexa ao abrir (até 1 hora depois, para refazer envio que falhou) e quando o cadastro devolve. Mesma regra do banco. */
export const JANELA_ANEXO_VENDEDOR_MIN = 60;
export const vendedorPodeAnexar = (sol: Pick<Solicitacao, 'etapa' | 'criadaEm'>, agora = Date.now()) =>
  sol.etapa === 'aguardando_documentos' || ((sol.etapa === 'fiscal' || sol.etapa === 'recebida') && agora - new Date(sol.criadaEm).getTime() < JANELA_ANEXO_VENDEDOR_MIN * 60_000);

/** Título de documento como o banco grava (espaços juntados); "" se inválido. */
export function tituloDocumento(t: string) {
  const n = t.trim().replace(/\s+/g, ' ');
  return n.length >= 2 && n.length <= 80 ? n : '';
}

export const codigo = (numero: number) => `CAD-${String(numero).padStart(4, '0')}`;

/** CNPJ/CPF guardado só com letras e números → formato de leitura. */
export function fmtDoc(d: string) {
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  return d;
}

const MOEDA = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const moeda = (v: number | null | undefined) => (v === null || v === undefined ? '-' : MOEDA.format(v));

/** "1.234,56" (CampoMoeda) → 1234.56; vazio → null. */
export function lerMoeda(texto: string): number | null {
  const s = texto.replace(/R\$|\s/g, '');
  if (!s) return null;
  const n = Number(s.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

const FUSO = 'America/Sao_Paulo';
export const dataHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
export const data = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: FUSO }) : '-');

const DIA = 86_400_000;
export const diasDesde = (iso: string, agora = Date.now()) => Math.floor((agora - new Date(iso).getTime()) / DIA);
export function haQuanto(iso: string, agora = Date.now()) {
  const d = diasDesde(iso, agora);
  return d <= 0 ? 'hoje' : d === 1 ? 'há 1 dia' : `há ${d} dias`;
}
/** Em aberto e sem movimentação há `diasAlerta` dias ou mais. */
export const parada = (s: Solicitacao, diasAlerta: number, agora = Date.now()) => emAberto(s.etapa) && diasDesde(s.atualizadaEm, agora) >= diasAlerta;

/** Escolhas da aprovação para a tela do SIG além de cobrança, prazo e vendedor (migração 0069; textos das listas do SIG). */
export interface FichaSig {
  atividade?: string;
  grau_risco?: string;
  tipo_contribuinte?: string;
  cst?: string;
  isento_pis_cofins?: string;
  /** aaaa-mm-dd */
  vencimento_limite?: string;
  /** Grupo de Clientes do SIG (aba Vendas); 2 = VAGO. Desde 0070. */
  grupo_clientes?: string;
}

export type Motivo = 'novo' | 'atualizacao' | 'recriacao';
export const NOME_MOTIVO: Record<Motivo, string> = { novo: 'Cadastro novo', atualizacao: 'Atualização de cadastro', recriacao: 'Recriação de cadastro' };

/** Etiquetas de telefone da aba Endereços do SIG (pedido de 17/12/2026); até 6 linhas, como no SIG. */
export const TIPOS_TELEFONE = ['Comercial', 'Assistente', 'WhatsApp', 'Residencial'] as const;
export type TipoTelefone = (typeof TIPOS_TELEFONE)[number];
export const MAX_TELEFONES = 6;
export interface Telefone {
  numero: string;
  tipo: TipoTelefone;
}
export interface Referencia {
  empresa: string;
  telefone: string;
}
export interface Entrega {
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
}
/** Campo Pessoa do SIG, respondido pelo Fiscal. */
export const PESSOAS_SIG = ['Jurídica', 'Física', 'CEI', 'Jurídica não contribuinte'] as const;

/** Endereço numa linha. */
export const enderecoTexto = (e: { logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string; cep: string }) =>
  [[e.logradouro, e.numero].filter(Boolean).join(', '), e.complemento, e.bairro, e.uf && e.cidade ? `${e.cidade}/${e.uf}` : e.cidade, fmtCep(e.cep)].filter(Boolean).join(' · ');

/** Clientes do SIG com a mesma raiz de CNPJ que estão num grupo (0070): sinal para a aprovação. */
export interface GrupoPorRaiz {
  /** Grupo mais comum entre eles (sugestão). */
  grupo: number;
  /** Códigos no SIG e grupo de cada um (até 5). */
  clientes: { cliente: number; grupo: number }[];
}
