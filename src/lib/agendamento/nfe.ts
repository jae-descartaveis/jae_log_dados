import type { SupabaseClient } from '@supabase/supabase-js';
import { hojeSP, INICIO_NFE, somarDias } from './regras';

/**
 * Notas fiscais de entrada pela API de NF-e do Grupo JAE (contabilidade), 02/12/2026. Mostra os itens da NF
 * desde o agendamento, sem esperar a nota chegar no WMS.
 *
 * Como a API funciona (testado em 02/12/2026):
 *  - POST /auth/token {cnpj, email, codigoAcesso} -> {token, tipo_token: 'Bearer', expira_em: 15} (minutos);
 *  - GET /api/v1/nfes/buscar?dt_inicial&dt_fim&tipo_nota=0 -> {quantidade, nfes: [...]}. Não busca por número
 *    nem por chave: por isso as notas ficam no banco (ag_nfe) e as telas leem de lá;
 *  - na listagem de entradas, Type 1 = nota emitida por terceiro para o grupo (a que interessa ao recebimento);
 *    Type 0 = nota de entrada emitida pela própria JAE (devolução de cliente etc.), ignorada;
 *  - GET /api/v1/xml/obter?file_id=<File>&tipo=nfe&dt_emissao -> {quantidade, xmls: ['<nfeProc ...>']};
 *  - a credencial atual só enxerga a JAE Ilha (os outros CNPJs do grupo voltam vazios).
 * Régua (02/12/2026): sem retroativos. Os cabeçalhos de todas as notas de fornecedor da janela vão para o banco
 * (listar é barato), mas o XML (itens) só é baixado para NFs que estão em agendamentos com data a partir de
 * INICIO_NFE (30/11/2026), e a tela só abre os itens desses agendamentos.
 * Credenciais em JAE_NFE_API_URL / _CNPJ / _EMAIL / _CODIGO. O código tem "$": no .env.local vai escapado
 * (\$) e o Next tira a barra; na Vercel e no GitHub vai puro. Nunca registrar token, código nem corpo do login.
 * Sem import de Next: usado pela rota /api/agendamento/nfe e pelo robô do GitHub (scripts/agendamento).
 */

/** CNPJs do grupo (filtro opcional da API). */
export const CNPJS_GRUPO = ['04220523000102', '27339880000181', '13723380000134', '52602774000196'];
/** Janela padrão do robô: últimos N dias de emissão. */
export const JANELA_DIAS = 5;
/** A NF do agendamento é procurada entre N dias antes e alguns dias depois da data agendada. */
const DIAS_ANTES = 60;
const DIAS_DEPOIS = 7;
/** Botão da tela: lista os últimos N dias antes da data agendada (até hoje). */
const DIAS_SOB_DEMANDA = 10;

// ---------- Cliente da API ----------

export type TipoNota = 0 | 1 | 2; // ENTRADA, SAÍDA, AMBOS
export type TipoDocumento = 'nfe' | 'nfse' | 'cte';

/** Uma nota da listagem (campos como vêm da API, inclusive os nomes com erro de digitação "Cnjp"). */
export interface NotaLista {
  Id: string;
  Canceled: boolean;
  Type: number;
  Key: string;
  CnjpClient: string;
  Issuer: string;
  CnjpIssuer: string;
  Recipient: string;
  CnpjRecipient: string;
  Value: number;
  DateEmission: string;
  File: string;
  Serie: number;
  NfeNumber: number;
  Manifestacao: number;
  MovementType: string;
}

export class ErroApiNfe extends Error {}
/**
 * HTTP 429. Medido em 02/12/2026: o XML aceita 5 chamadas por minuto (janela fixa de 60 s); o login também tem
 * limite. Não adianta repetir em seguida: o robô espera a janela virar e a tela avisa para tentar em 1 minuto.
 */
export class ErroLimiteNfe extends ErroApiNfe {}
/** Espera entre dois XMLs no robô (5 por minuto). */
export const RITMO_XML_MS = 12_500;

function configuracao() {
  const url = process.env.JAE_NFE_API_URL?.replace(/\/$/, '');
  const cnpj = process.env.JAE_NFE_API_CNPJ?.replace(/\D/g, '');
  const email = process.env.JAE_NFE_API_EMAIL;
  const codigoAcesso = process.env.JAE_NFE_API_CODIGO;
  if (!url || !cnpj || !email || !codigoAcesso) throw new ErroApiNfe('Faltam as variáveis JAE_NFE_API_URL, _CNPJ, _EMAIL e/ou _CODIGO.');
  return { url, cnpj, email, codigoAcesso };
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch com timeout e até 3 tentativas (espera 1 s, 2 s) para erro de rede e 5xx. 429 vira ErroLimiteNfe. */
async function requisitar(url: string, init: RequestInit, rotulo: string): Promise<Response> {
  let ultimo = '';
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    if (tentativa) await esperar(1000 * 2 ** (tentativa - 1));
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
      if (r.status === 429) throw new ErroLimiteNfe(`API de NF-e (${rotulo}): limite de chamadas por minuto atingido.`);
      if (r.status >= 500) {
        ultimo = `HTTP ${r.status}`;
        continue;
      }
      return r;
    } catch (e) {
      if (e instanceof ErroLimiteNfe) throw e;
      ultimo = e instanceof Error ? (e.name === 'TimeoutError' ? 'tempo esgotado' : e.message) : String(e);
    }
  }
  throw new ErroApiNfe(`API de NF-e (${rotulo}): ${ultimo}`);
}

export class ClienteNfe {
  private token: string | null = null;
  private expiraEm = 0;
  private cfg = configuracao();

  private async autenticar() {
    const { url, cnpj, email, codigoAcesso } = this.cfg;
    const r = await requisitar(`${url}/auth/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cnpj, email, codigoAcesso }) }, 'login');
    if (!r.ok) throw new ErroApiNfe(r.status === 401 ? 'API de NF-e: credenciais recusadas (confira JAE_NFE_API_*).' : `API de NF-e (login): HTTP ${r.status}`);
    const j = (await r.json()) as { token: string; expira_em: number };
    this.token = j.token;
    // expira_em = minutos de validade; renova 1 minuto antes.
    this.expiraEm = Date.now() + Math.max(1, (Number(j.expira_em) || 15) - 1) * 60_000;
  }

  private async get<T>(caminho: string, params: Record<string, string | number | undefined>, rotulo: string): Promise<T> {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, String(v));
    for (let renovou = false; ; renovou = true) {
      if (!this.token || Date.now() >= this.expiraEm) await this.autenticar();
      const r = await requisitar(`${this.cfg.url}${caminho}?${q}`, { headers: { Authorization: `Bearer ${this.token}` } }, rotulo);
      if (r.status === 401 && !renovou) {
        this.token = null;
        continue;
      }
      if (!r.ok) {
        const detalhe = ((await r.json().catch(() => ({}))) as { detail?: unknown }).detail;
        throw new ErroApiNfe(`API de NF-e (${rotulo}): HTTP ${r.status}${typeof detalhe === 'string' ? ` ${detalhe}` : ''}`);
      }
      return (await r.json()) as T;
    }
  }

  private async buscar(rota: 'nfes' | 'ctes' | 'nfses', de: string, ate: string, tipo: TipoNota, cnpj?: string) {
    const j = await this.get<Record<string, unknown>>(`/api/v1/${rota}/buscar`, { dt_inicial: de, dt_fim: ate, tipo_nota: tipo, cnpj }, `buscar ${rota}`);
    return (Object.values(j).find(Array.isArray) ?? []) as NotaLista[];
  }

  /** NF-e do período (padrão: entradas). cnpj vazio = todas as empresas que a credencial enxerga. */
  buscarNfes = (de: string, ate: string, tipo: TipoNota = 0, cnpj?: string) => this.buscar('nfes', de, ate, tipo, cnpj);
  /** Ainda não usados (fretes e serviços); o formato da resposta não foi conferido. */
  buscarCtes = (de: string, ate: string, tipo: TipoNota = 0, cnpj?: string) => this.buscar('ctes', de, ate, tipo, cnpj);
  buscarNfses = (de: string, ate: string, tipo: TipoNota = 0, cnpj?: string) => this.buscar('nfses', de, ate, tipo, cnpj);

  /** XML (texto) de um documento da listagem. */
  async obterXml(fileId: string, dtEmissao: string, tipo: TipoDocumento = 'nfe', cnpj?: string): Promise<string> {
    const j = await this.get<{ xmls?: string[] }>('/api/v1/xml/obter', { file_id: fileId, tipo, dt_emissao: dtEmissao, cnpj }, 'XML');
    const xml = j.xmls?.[0];
    if (!xml) throw new ErroApiNfe('API de NF-e (XML): resposta sem XML.');
    return xml;
  }
}

// ---------- Leitura do XML (NF-e 4.00) ----------

export interface ItemNfe {
  nItem: number;
  codigo: string | null;
  ean: string | null;
  eanTrib: string | null;
  descricao: string | null;
  ncm: string | null;
  cfop: string | null;
  unidade: string | null;
  quantidade: number | null;
  valorUnitario: number | null;
  valor: number | null;
  unidadeTrib: string | null;
  quantidadeTrib: number | null;
  pedido: string | null;
  itemPedido: string | null;
}

export interface NfeLida {
  chave: string;
  numero: number;
  serie: number | null;
  emissao: string; // AAAA-MM-DD
  natureza: string | null;
  emitenteCnpj: string | null;
  emitenteNome: string | null;
  emitenteFantasia: string | null;
  destinatarioCnpj: string | null;
  destinatarioNome: string | null;
  valor: number | null;
  valorProdutos: number | null;
  frete: number | null;
  desconto: number | null;
  /** Relatório de Movimentação (03/12/2026): UF do emitente e impostos do total da nota. */
  emitenteUf: string | null;
  icms: number | null;
  icmsSt: number | null;
  ipi: number | null;
  outras: number | null;
  transportadora: string | null;
  volumes: number | null;
  pesoBruto: number | null;
  pesoLiquido: number | null;
  observacoes: string | null;
  itens: ItemNfe[];
}

const entidades = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');

/** Conteúdo dos elementos <tag> (aceita prefixo de namespace e atributos). */
const blocos = (xml: string, tag: string) =>
  [...xml.matchAll(new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, 'g'))].map((m) => m[1]);
const bloco = (xml: string | null | undefined, tag: string) => (xml ? (blocos(xml, tag)[0] ?? null) : null);
const texto = (xml: string | null | undefined, tag: string) => {
  const b = bloco(xml, tag);
  const t = b === null ? '' : entidades(b).trim();
  return t || null;
};
const numero = (v: string | null) => (v === null || v === '' || isNaN(Number(v)) ? null : Number(v));
const soma = (vs: (number | null)[]) => (vs.some((v) => v !== null) ? vs.reduce<number>((s, v) => s + (v ?? 0), 0) : null);
const semGtin = (v: string | null) => (v && /^\d+$/.test(v) ? v : null); // "SEM GTIN" -> null

/** Lê uma NF-e (nfeProc ou NFe). Lança erro se não achar infNFe. */
export function lerXmlNfe(xml: string): NfeLida {
  const inf = xml.match(/<(?:[\w-]+:)?infNFe\b([^>]*)>([\s\S]*?)<\/(?:[\w-]+:)?infNFe>/);
  if (!inf) throw new Error('XML sem infNFe (não é uma NF-e).');
  const chave = inf[1].match(/Id\s*=\s*"(?:NFe)?(\d{44})"/)?.[1];
  if (!chave) throw new Error('infNFe sem chave de acesso.');
  const corpo = inf[2];
  const ide = bloco(corpo, 'ide');
  const emit = bloco(corpo, 'emit');
  const dest = bloco(corpo, 'dest');
  const tot = bloco(bloco(corpo, 'total'), 'ICMSTot');
  const transp = bloco(corpo, 'transp');
  const vols = transp ? blocos(transp, 'vol') : [];
  const emissao = (texto(ide, 'dhEmi') ?? texto(ide, 'dEmi') ?? '').slice(0, 10);

  const itens: ItemNfe[] = [...corpo.matchAll(/<(?:[\w-]+:)?det\s[^>]*nItem\s*=\s*"(\d+)"[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?det>/g)].map((m) => {
    const p = bloco(m[2], 'prod');
    return {
      nItem: Number(m[1]),
      codigo: texto(p, 'cProd'),
      ean: semGtin(texto(p, 'cEAN')),
      eanTrib: semGtin(texto(p, 'cEANTrib')),
      descricao: texto(p, 'xProd'),
      ncm: texto(p, 'NCM'),
      cfop: texto(p, 'CFOP'),
      unidade: texto(p, 'uCom'),
      quantidade: numero(texto(p, 'qCom')),
      valorUnitario: numero(texto(p, 'vUnCom')),
      valor: numero(texto(p, 'vProd')),
      unidadeTrib: texto(p, 'uTrib'),
      quantidadeTrib: numero(texto(p, 'qTrib')),
      pedido: texto(p, 'xPed'),
      itemPedido: texto(p, 'nItemPed'),
    };
  });

  return {
    chave,
    numero: Number(texto(ide, 'nNF')),
    serie: numero(texto(ide, 'serie')),
    emissao,
    natureza: texto(ide, 'natOp'),
    emitenteCnpj: texto(emit, 'CNPJ') ?? texto(emit, 'CPF'),
    emitenteNome: texto(emit, 'xNome'),
    emitenteFantasia: texto(emit, 'xFant'),
    destinatarioCnpj: texto(dest, 'CNPJ') ?? texto(dest, 'CPF'),
    destinatarioNome: texto(dest, 'xNome'),
    valor: numero(texto(tot, 'vNF')),
    valorProdutos: numero(texto(tot, 'vProd')),
    frete: numero(texto(tot, 'vFrete')),
    desconto: numero(texto(tot, 'vDesc')),
    emitenteUf: texto(bloco(emit, 'enderEmit'), 'UF'),
    icms: numero(texto(tot, 'vICMS')),
    icmsSt: numero(texto(tot, 'vST')),
    ipi: numero(texto(tot, 'vIPI')),
    outras: numero(texto(tot, 'vOutro')),
    transportadora: texto(bloco(transp, 'transporta'), 'xNome'),
    volumes: soma(vols.map((v) => numero(texto(v, 'qVol')))),
    pesoBruto: soma(vols.map((v) => numero(texto(v, 'pesoB')))),
    pesoLiquido: soma(vols.map((v) => numero(texto(v, 'pesoL')))),
    observacoes: texto(bloco(corpo, 'infAdic'), 'infCpl'),
    itens,
  };
}

// ---------- Sincronização (API -> banco) ----------

export interface ResultadoSincronizacao {
  ok: boolean;
  de: string;
  ate: string;
  encontradas: number;
  novas: number;
  xmls: number;
  erros: number;
  erro?: string;
}

const emLotes = <T>(l: T[], n: number) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));

/** Baixa o XML de uma nota, lê e grava cabeçalho completo + itens. */
async function gravarXml(sb: SupabaseClient, cli: ClienteNfe, n: { chave: string; file_id: string; emissao: string }) {
  try {
    const x = lerXmlNfe(await cli.obterXml(n.file_id, n.emissao));
    if (x.chave !== n.chave) throw new Error('XML de outra chave.');
    const { error: e1 } = await sb
      .from('ag_nfe')
      .update({
        serie: x.serie,
        natureza: x.natureza,
        emitente_cnpj: x.emitenteCnpj,
        emitente_nome: x.emitenteNome,
        emitente_fantasia: x.emitenteFantasia,
        destinatario_cnpj: x.destinatarioCnpj,
        destinatario_nome: x.destinatarioNome,
        valor: x.valor,
        valor_produtos: x.valorProdutos,
        frete: x.frete,
        desconto: x.desconto,
        emitente_uf: x.emitenteUf,
        icms: x.icms ?? 0, // nunca null depois do XML: null = ainda falta baixar (Relatório de Movimentação)
        icms_st: x.icmsSt,
        ipi: x.ipi,
        outras: x.outras,
        transportadora: x.transportadora,
        volumes: x.volumes,
        peso_bruto: x.pesoBruto,
        peso_liquido: x.pesoLiquido,
        observacoes: x.observacoes,
        itens_em: new Date().toISOString(),
        erro: null,
        atualizado_em: new Date().toISOString(),
      })
      .eq('chave', n.chave);
    if (e1) throw new Error(e1.message);
    await sb.from('ag_nfe_itens').delete().eq('chave', n.chave);
    const linhas = x.itens.map((i) => ({
      chave: n.chave,
      n_item: i.nItem,
      codigo: i.codigo,
      ean: i.ean,
      ean_trib: i.eanTrib,
      descricao: i.descricao,
      ncm: i.ncm,
      cfop: i.cfop,
      unidade: i.unidade,
      quantidade: i.quantidade,
      valor_unitario: i.valorUnitario,
      valor: i.valor,
      unidade_trib: i.unidadeTrib,
      quantidade_trib: i.quantidadeTrib,
      pedido: i.pedido,
      item_pedido: i.itemPedido,
    }));
    for (const lote of emLotes(linhas, 500)) {
      const { error } = await sb.from('ag_nfe_itens').insert(lote);
      if (error) throw new Error(error.message);
    }
    return true;
  } catch (e) {
    if (e instanceof ErroLimiteNfe) throw e; // não é problema da nota: quem chamou decide se espera
    await sb.from('ag_nfe').update({ erro: (e instanceof Error ? e.message : String(e)).slice(0, 300), atualizado_em: new Date().toISOString() }).eq('chave', n.chave);
    return false;
  }
}

/**
 * Lista as entradas do período na API, grava o cabeçalho das notas de fornecedor (novas e alteradas, ex.:
 * cancelamento) e baixa o XML só das que ainda não têm itens. Idempotente (chave de acesso = identificador).
 * `numero`: baixa XML só das notas com esse número (botão da tela, para responder rápido).
 * Robô: um XML a cada RITMO_XML_MS e, se a API recusar pelo limite, espera a janela de 1 minuto e continua.
 * Tela: no limite, para na hora e devolve o aviso. O que não deu para baixar fica para a próxima execução.
 */
export async function sincronizarNfe(
  sb: SupabaseClient,
  opcoes: { de: string; ate: string; origem: 'robo' | 'tela' | 'pedido'; numero?: number; limiteXml?: number },
): Promise<ResultadoSincronizacao> {
  const { de, ate, numero: nf } = opcoes;
  // 'pedido' (botão da tela atendido pelo robô local) se comporta como o robô: espera o limite da API virar.
  const origem = opcoes.origem;
  const robo = origem !== 'tela';
  const limiteXml = opcoes.limiteXml ?? (origem === 'robo' ? 40 : 3);
  const res: ResultadoSincronizacao = { ok: true, de, ate, encontradas: 0, novas: 0, xmls: 0, erros: 0 };
  try {
    const cli = new ClienteNfe();
    // Sem File não há XML para baixar (4 de 551 em novembro/2026): ficam de fora até a API ter o arquivo.
    const lista = (await cli.buscarNfes(de, ate, 0)).filter((n) => n.Type === 1 && /^\d{44}$/.test(n.Key) && n.File);
    res.encontradas = lista.length;
    const chaves = lista.map((n) => n.Key);
    const existentes = new Set<string>();
    for (const lote of emLotes(chaves, 100)) {
      const { data, error } = await sb.from('ag_nfe').select('chave').in('chave', lote);
      if (error) throw new Error(error.message);
      for (const r of data ?? []) existentes.add(r.chave);
    }
    res.novas = chaves.filter((c) => !existentes.has(c)).length;

    const agora = new Date().toISOString();
    const cabecalhos = lista.map((n) => ({
      chave: n.Key,
      numero: n.NfeNumber,
      serie: n.Serie ?? null,
      emissao: n.DateEmission.slice(0, 10),
      emitente_cnpj: n.CnjpIssuer || null,
      emitente_nome: n.Issuer || null,
      destinatario_cnpj: n.CnpjRecipient || null,
      destinatario_nome: n.Recipient || null,
      valor: n.Value ?? null,
      cancelada: !!n.Canceled,
      file_id: n.File,
      atualizado_em: agora,
    }));
    for (const lote of emLotes(cabecalhos, 200)) {
      const { error } = await sb.from('ag_nfe').upsert(lote, { onConflict: 'chave' });
      if (error) throw new Error(error.message);
    }

    // XML só das NFs que estão em agendamentos a partir de INICIO_NFE (botão da tela: só a NF pedida). Procura
    // em todo o banco, não só na listagem de agora: a NF pode ter sido digitada no agendamento depois.
    const numeros = nf ? [nf] : await numerosAgendados(sb);
    let pendentes: { chave: string; file_id: string; emissao: string }[] = [];
    for (const lote of emLotes(numeros, 100)) {
      const { data, error } = await sb
        .from('ag_nfe')
        .select('chave,file_id,emissao')
        .in('numero', lote)
        // Sem itens, ou baixada antes de 03/12/2026 (sem UF e impostos do Relatório de Movimentação): o mesmo
        // download preenche os dois; os itens continuam aparecendo enquanto isso.
        .or('itens_em.is.null,icms.is.null')
        .eq('cancelada', false)
        .gte('emissao', somarDias(INICIO_NFE, -DIAS_ANTES));
      if (error) throw new Error(error.message);
      pendentes.push(...(data ?? []));
    }
    // Mais recentes primeiro: são as que vão chegar antes.
    pendentes = pendentes.sort((a, b) => b.emissao.localeCompare(a.emissao)).slice(0, limiteXml);
    for (let i = 0; i < pendentes.length; i++) {
      if (i && robo) await esperar(RITMO_XML_MS);
      let ok: boolean;
      try {
        ok = await gravarXml(sb, cli, pendentes[i]);
      } catch (e) {
        if (!(e instanceof ErroLimiteNfe) || !robo) throw e;
        await esperar(61_000);
        ok = await gravarXml(sb, cli, pendentes[i]);
      }
      if (ok) res.xmls++;
      else res.erros++;
    }
  } catch (e) {
    res.ok = false;
    res.erro =
      e instanceof ErroLimiteNfe && origem === 'tela'
        ? 'A API de NF-e aceita poucas consultas por minuto e está no limite agora. Tente de novo em 1 minuto.'
        : e instanceof Error
          ? e.message
          : String(e);
  }
  await sb.from('ag_nfe_sincronizacao').insert({ origem, de, ate, encontradas: res.encontradas, novas: res.novas, xmls: res.xmls, erros: res.erros, erro: res.erro ?? null });
  return res;
}

/** Números de NF das notas de agendamentos com data a partir de INICIO_NFE. */
async function numerosAgendados(sb: SupabaseClient): Promise<number[]> {
  const nums = new Set<number>();
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb
      .from('ag_notas')
      .select('nf_numero, ag_agendamentos!inner(data_agenda)')
      .gte('ag_agendamentos.data_agenda', INICIO_NFE)
      .not('nf_numero', 'is', null)
      .order('id')
      .range(de, de + 999);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      const n = numeroNf(r.nf_numero);
      if (n) nums.add(n);
    }
    if ((data ?? []).length < 1000) break;
  }
  return [...nums];
}

/** Período do botão da tela para uma data agendada: alguns dias antes dela, sem passar de hoje. */
export function periodoSobDemanda(dataAgenda: string) {
  const hoje = hojeSP();
  const ate = [somarDias(dataAgenda, 1), hoje].sort()[0];
  const base = [dataAgenda, hoje].sort()[0];
  return { de: somarDias(base, -DIAS_SOB_DEMANDA), ate };
}

// ---------- Botão "Buscar agora" (pedidos atendidos pelo robô local, 10/12/2026) ----------

export type SituacaoPedido = 'pendente' | 'rodando' | 'feito' | 'erro';
export interface PedidoNfe {
  id: number;
  pedidoEm: string;
  situacao: SituacaoPedido;
  concluidoEm: string | null;
  resultado: string | null;
}
/** Pedido "rodando" há mais que isso: o robô caiu no meio; volta para a fila. */
const PEDIDO_TRAVADO_MIN = 20; // a sincronização geral leva até ~10 min (40 XMLs a 5 por minuto)
/** A tela mostra o último pedido da NF por este tempo. */
const PEDIDO_VISIVEL_H = 3;

const pedidoDe = (r: { id: number; pedido_em: string; situacao: SituacaoPedido; concluido_em: string | null; resultado: string | null }): PedidoNfe => ({
  id: r.id,
  pedidoEm: r.pedido_em,
  situacao: r.situacao,
  concluidoEm: r.concluido_em,
  resultado: r.resultado,
});

/** Nota de um pedido 'nf'; undefined = pedido 'geral' (sincronização completa). */
type AlvoPedido = { nf: string; fornecedor: string; dataAgenda: string } | undefined;

/** Último pedido recente desta nota (ou o último geral, sem alvo). null = nenhum nas últimas horas. */
export async function ultimoPedidoNfe(sb: SupabaseClient, alvo: AlvoPedido): Promise<PedidoNfe | null> {
  let q = sb
    .from('ag_nfe_pedidos')
    .select('id,pedido_em,situacao,concluido_em,resultado')
    .gte('pedido_em', new Date(Date.now() - PEDIDO_VISIVEL_H * 3_600_000).toISOString());
  q = alvo ? q.eq('tipo', 'nf').eq('nf', alvo.nf).eq('fornecedor', alvo.fornecedor).eq('data_agenda', alvo.dataAgenda) : q.eq('tipo', 'geral');
  const { data, error } = await q.order('id', { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return data?.[0] ? pedidoDe(data[0]) : null;
}

/** Registra o pedido (ou devolve o que já está na fila para o mesmo alvo). */
export async function pedirBuscaNfe(sb: SupabaseClient, alvo: AlvoPedido, por: string | null): Promise<PedidoNfe> {
  const atual = await ultimoPedidoNfe(sb, alvo);
  if (atual && (atual.situacao === 'pendente' || atual.situacao === 'rodando')) return atual;
  const linha: Record<string, string | null> = alvo
    ? { tipo: 'nf', nf: alvo.nf, fornecedor: alvo.fornecedor, data_agenda: alvo.dataAgenda, pedido_por: por }
    : { tipo: 'geral', pedido_por: por };
  const { data, error } = await sb.from('ag_nfe_pedidos').insert(linha).select('id,pedido_em,situacao,concluido_em,resultado').single();
  if (error) throw new Error(error.message);
  return pedidoDe(data);
}

/** Quando a última sincronização com a contabilidade terminou (qualquer origem). */
export async function ultimaSincronizacaoNfe(sb: SupabaseClient): Promise<{ em: string; ok: boolean } | null> {
  const { data } = await sb.from('ag_nfe_sincronizacao').select('executado_em,erro').order('id', { ascending: false }).limit(1);
  return data?.[0] ? { em: data[0].executado_em, ok: !data[0].erro } : null;
}

/** Pedido geral: a mesma sincronização dos horários fixos (últimos JANELA_DIAS dias, até 40 XMLs). */
async function atenderGeral(sb: SupabaseClient): Promise<{ situacao: SituacaoPedido; resultado: string }> {
  const ate = hojeSP();
  const r = await sincronizarNfe(sb, { de: somarDias(ate, -(JANELA_DIAS - 1)), ate, origem: 'pedido' });
  if (!r.ok) return { situacao: 'erro', resultado: `Falha na consulta à contabilidade: ${r.erro}` };
  return {
    situacao: 'feito',
    resultado: `${r.encontradas} nota(s) de fornecedor na contabilidade, ${r.novas} nova(s), itens de ${r.xmls} nota(s) baixados${r.erros ? `, ${r.erros} com erro` : ''}.`,
  };
}

/** Pedido de uma NF: lista os dias antes da data agendada e baixa só ela. */
async function atenderNf(sb: SupabaseClient, p: { nf: string; fornecedor: string; data_agenda: string }): Promise<{ situacao: SituacaoPedido; resultado: string }> {
  const num = numeroNf(p.nf);
  if (!num) return { situacao: 'erro', resultado: 'Número de NF inválido.' };
  const r = await sincronizarNfe(sb, { ...periodoSobDemanda(p.data_agenda), origem: 'pedido', numero: num, limiteXml: 3 });
  if (!r.ok) return { situacao: 'erro', resultado: `Falha na consulta à contabilidade: ${r.erro}` };
  const nota = await procurarNfe(sb, p.nf, p.fornecedor, p.data_agenda).catch(() => null);
  return {
    situacao: 'feito',
    resultado: !nota
      ? `A contabilidade ainda não tem a NF ${num} deste fornecedor.`
      : nota.semItens
        ? 'Nota encontrada, mas os itens não vieram. Tente de novo em alguns minutos.'
        : `Itens da NF ${num} baixados.`,
  };
}

/**
 * Robô local (scripts/agendamento/nfe-pedidos.ts): atende os pedidos da fila, um por vez (geral = sincronização
 * completa; nf = só aquela nota). Devolve quantos atendeu (0 = fila vazia).
 */
export async function atenderPedidosNfe(sb: SupabaseClient): Promise<number> {
  const agora = () => new Date().toISOString();
  await sb
    .from('ag_nfe_pedidos')
    .update({ situacao: 'pendente', iniciado_em: null })
    .eq('situacao', 'rodando')
    .lt('iniciado_em', new Date(Date.now() - PEDIDO_TRAVADO_MIN * 60_000).toISOString());
  const { data: fila, error } = await sb.from('ag_nfe_pedidos').select('id,tipo,nf,fornecedor,data_agenda').eq('situacao', 'pendente').order('id');
  if (error) throw new Error(error.message);
  let atendidos = 0;
  for (const p of fila ?? []) {
    // Marca só se ainda estiver pendente (outra execução pode ter pegado).
    const { data: pego } = await sb.from('ag_nfe_pedidos').update({ situacao: 'rodando', iniciado_em: agora() }).eq('id', p.id).eq('situacao', 'pendente').select('id');
    if (!pego?.length) continue;
    const { situacao, resultado } = p.tipo === 'geral' ? await atenderGeral(sb) : await atenderNf(sb, p);
    await sb.from('ag_nfe_pedidos').update({ situacao, resultado, concluido_em: agora() }).eq('id', p.id);
    atendidos++;
  }
  return atendidos;
}

// ---------- Nota do agendamento -> NF-e ----------

const IGNORAR = new Set(['LTDA', 'EIRELI', 'EPP', 'MEI', 'COMERCIO', 'COM', 'INDUSTRIA', 'IND', 'DISTRIBUIDORA', 'DIST', 'PRODUTOS', 'IMPORTACAO', 'EXPORTACAO', 'BRASIL', 'DAS', 'DOS', 'LTD', 'CIA', 'GRUPO']);
const normalizar = (s: string | null | undefined) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
// Palavras de 2 letras só com número ("3M").
const palavras = (s: string | null | undefined) =>
  normalizar(s)
    .split(' ')
    .filter((p) => (p.length >= 3 || (p.length === 2 && /\d/.test(p))) && !IGNORAR.has(p));

/** Quantas palavras do fornecedor do agendamento aparecem no nome (razão social ou fantasia) do emitente. */
export function semelhancaFornecedor(fornecedor: string, ...nomes: (string | null | undefined)[]) {
  // Nome igual (ou contido) vale sempre, mesmo sem palavra que sobre ao filtro.
  const f = normalizar(fornecedor);
  if (f && nomes.some((n) => normalizar(n) && (normalizar(n).includes(f) || f.includes(normalizar(n))))) return Math.max(1, palavras(fornecedor).length);
  const alvo = nomes.flatMap(palavras);
  return palavras(fornecedor).filter((p) => alvo.some((a) => a === p || (p.length >= 4 && (a.startsWith(p) || p.startsWith(a))))).length;
}

export interface NfeAgendamento {
  chave: string;
  numero: number;
  serie: number | null;
  emissao: string;
  emitenteCnpj: string | null;
  emitenteNome: string | null;
  emitenteFantasia: string | null;
  valor: number | null;
  volumes: number | null;
  pesoBruto: number | null;
  transportadora: string | null;
  observacoes: string | null;
  cancelada: boolean;
  /** Itens ainda não baixados (a nota já está na lista da API, falta o XML). */
  semItens: boolean;
  /** O nome do emitente não lembra o fornecedor do agendamento: conferir. */
  conferirFornecedor: boolean;
  /** Outras notas com o mesmo número no período (de outros emitentes). */
  outras: number;
  itens: ItemNfe[];
}

/** Só o número da NF (sem série, zeros à esquerda ou pontuação). null se não for um número. */
export function numeroNf(nf: string | null | undefined): number | null {
  const d = (nf ?? '').split(/[/-]/)[0].replace(/\D/g, '');
  return d ? Number(d) : null;
}

export interface NotaParecida {
  numero: number;
  serie: number | null;
  emissao: string;
  cancelada: boolean;
}

/**
 * NF não achada (10/12/2026): notas recentes do mesmo fornecedor na contabilidade, para pegar número digitado
 * diferente no agendamento (ex.: 000189 no agendamento e 1000189 na nota; 1680 no agendamento e 1676 na nota).
 */
export async function notasDoFornecedor(sb: SupabaseClient, fornecedor: string, dataAgenda: string): Promise<NotaParecida[]> {
  const { data, error } = await sb
    .from('ag_nfe')
    .select('numero,serie,emissao,cancelada,emitente_nome,emitente_fantasia')
    .gte('emissao', somarDias(dataAgenda, -15))
    .lte('emissao', somarDias(dataAgenda, DIAS_DEPOIS))
    .order('emissao', { ascending: false })
    .limit(2000);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((n) => semelhancaFornecedor(fornecedor, n.emitente_nome, n.emitente_fantasia) > 0)
    .slice(0, 8)
    .map((n) => ({ numero: n.numero, serie: n.serie, emissao: n.emissao, cancelada: n.cancelada }));
}

/** Procura no banco a NF-e de uma nota do agendamento: mesmo número, emissão perto da data, emitente parecido. */
export async function procurarNfe(sb: SupabaseClient, nf: string, fornecedor: string, dataAgenda: string): Promise<NfeAgendamento | null> {
  const num = numeroNf(nf);
  if (!num) return null;
  const { data, error } = await sb
    .from('ag_nfe')
    .select('chave,numero,serie,emissao,emitente_cnpj,emitente_nome,emitente_fantasia,valor,volumes,peso_bruto,transportadora,observacoes,cancelada,itens_em')
    .eq('numero', num)
    .gte('emissao', somarDias(dataAgenda, -DIAS_ANTES))
    .lte('emissao', somarDias(dataAgenda, DIAS_DEPOIS))
    .order('emissao', { ascending: false });
  if (error) throw new Error(error.message);
  if (!data?.length) return null;
  const pontuadas = data
    .map((n) => ({ n, s: semelhancaFornecedor(fornecedor, n.emitente_nome, n.emitente_fantasia) }))
    .sort((a, b) => b.s - a.s || Number(a.n.cancelada) - Number(b.n.cancelada));
  const { n, s } = pontuadas[0];
  const { data: itens, error: e2 } = await sb
    .from('ag_nfe_itens')
    .select('n_item,codigo,ean,ean_trib,descricao,ncm,cfop,unidade,quantidade,valor_unitario,valor,unidade_trib,quantidade_trib,pedido,item_pedido')
    .eq('chave', n.chave)
    .order('n_item');
  if (e2) throw new Error(e2.message);
  const num0 = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    chave: n.chave,
    numero: n.numero,
    serie: n.serie,
    emissao: n.emissao,
    emitenteCnpj: n.emitente_cnpj,
    emitenteNome: n.emitente_nome,
    emitenteFantasia: n.emitente_fantasia,
    valor: num0(n.valor),
    volumes: num0(n.volumes),
    pesoBruto: num0(n.peso_bruto),
    transportadora: n.transportadora,
    observacoes: n.observacoes,
    cancelada: n.cancelada,
    semItens: !n.itens_em,
    conferirFornecedor: s === 0,
    outras: data.length - 1,
    itens: (itens ?? []).map((i) => ({
      nItem: i.n_item,
      codigo: i.codigo,
      ean: i.ean,
      eanTrib: i.ean_trib,
      descricao: i.descricao,
      ncm: i.ncm,
      cfop: i.cfop,
      unidade: i.unidade,
      quantidade: num0(i.quantidade),
      valorUnitario: num0(i.valor_unitario),
      valor: num0(i.valor),
      unidadeTrib: i.unidade_trib,
      quantidadeTrib: num0(i.quantidade_trib),
      pedido: i.pedido,
      itemPedido: i.item_pedido,
    })),
  };
}
