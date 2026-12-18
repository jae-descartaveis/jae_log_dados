import 'server-only';
import { sessaoSig, sigConfigurado } from '@/lib/comum/sig2000';
import { clienteNoSig } from '../consultas';
import type { Fatores, Fonte, ResultadoFonte } from './tipos';

/**
 * Agente de crédito: consultas aos portais. Cada fonte devolve fatores normalizados (as regras e a IA só enxergam
 * esses fatores, nunca a resposta crua do portal) e um resumo curto para a tela.
 *
 * Fonte sem credencial no servidor volta "não configurada" e o agente segue com as outras; só não aprova sozinho se
 * ela estiver em agente_fontes_obrigatorias. Nenhuma fonte pode travar a análise: todas têm tempo limite.
 */

/** Dados da solicitação que as fontes usam (linha de cli_solicitacoes). */
export interface Pedido {
  tipo: 'PJ' | 'PF';
  doc: string;
  razao: string;
  uf: string;
  inscricaoEstadual: string;
}

const LIMITE_MS = 20_000;
const UA = { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; JAE-Credito/1.0)' };
type Json = Record<string, unknown>;
const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const simNao = (v: unknown) => (v === true || v === 'S' || v === 'SIM' ? 'sim' : v === false || v === 'N' || v === 'NAO' ? 'nao' : null);
const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

async function json(url: string, headers: Record<string, string> = {}): Promise<{ status: number; dados: Json | null }> {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(LIMITE_MS), headers: { ...UA, ...headers } });
  if (!r.ok) return { status: r.status, dados: null };
  return { status: r.status, dados: (await r.json()) as Json };
}

/** Roda a consulta com tempo limite e transforma qualquer erro em resultado (a análise nunca para por uma fonte). */
async function rodar(fonte: Fonte, configurada: boolean, fn: () => Promise<Omit<ResultadoFonte, 'fonte' | 'configurada' | 'ms'>>): Promise<ResultadoFonte> {
  const ini = Date.now();
  if (!configurada) return { fonte, configurada, ok: false, erro: 'Fonte não configurada no servidor.', resumo: [], fatores: {}, ms: 0 };
  try {
    const r = await Promise.race([
      fn(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('A consulta demorou demais.')), LIMITE_MS + 5_000)),
    ]);
    return { fonte, configurada, ...r, ms: Date.now() - ini };
  } catch (e) {
    return { fonte, configurada, ok: false, erro: e instanceof Error ? e.message : String(e), resumo: [], fatores: {}, ms: Date.now() - ini };
  }
}

const mesesDesde = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  const h = new Date();
  return (h.getUTCFullYear() - d.getUTCFullYear()) * 12 + (h.getUTCMonth() - d.getUTCMonth()) - (h.getUTCDate() < d.getUTCDate() ? 1 : 0);
};

// ---------- Receita Federal (BrasilAPI, reserva minhareceita.org; sem chave) ----------

const SITUACAO: Record<string, string> = { '1': 'NULA', '2': 'ATIVA', '3': 'SUSPENSA', '4': 'INAPTA', '8': 'BAIXADA' };

export function consultarReceita(p: Pedido): Promise<ResultadoFonte> {
  return rodar('receita', true, async () => {
    if (p.tipo === 'PF') return { ok: true, naoSeAplica: true, erro: '', resumo: ['Pessoa física: a Receita não tem consulta pública de CPF.'], fatores: {} };
    let { status, dados: d } = await json(`https://brasilapi.com.br/api/cnpj/v1/${p.doc}`).catch(() => ({ status: 0, dados: null as Json | null }));
    if (!d && status !== 404 && status !== 400) ({ status, dados: d } = await json(`https://minhareceita.org/${p.doc}`));
    if (status === 404 || status === 400) return { ok: true, erro: '', resumo: ['CNPJ não encontrado na Receita.'], fatores: { 'receita.situacao': 'NAO_ENCONTRADO' } };
    if (!d) throw new Error('A Receita não respondeu.');
    const situacao = (txt(d.descricao_situacao_cadastral) || SITUACAO[txt(d.situacao_cadastral)] || '').toUpperCase();
    const fundacao = txt(d.data_inicio_atividade);
    const idade = fundacao ? mesesDesde(fundacao) : null;
    const capital = num(d.capital_social);
    const porte = txt(d.porte || d.descricao_porte).toUpperCase();
    const uf = txt(d.uf).toUpperCase();
    const cnae = txt(d.cnae_fiscal);
    const f: Fatores = {
      'receita.situacao': situacao || null,
      'receita.idade_meses': idade,
      'receita.capital_social': capital,
      'receita.porte': porte || null,
      'receita.simples': simNao(d.opcao_pelo_simples),
      'receita.mei': simNao(d.opcao_pelo_mei),
      'receita.cnae': cnae || null,
      'receita.uf_confere': uf && p.uf ? (uf === p.uf.toUpperCase() ? 'sim' : 'nao') : null,
    };
    const socios = Array.isArray(d.qsa) ? d.qsa.length : null;
    return {
      ok: true,
      erro: '',
      fatores: f,
      resumo: [
        `Situação: ${situacao || 'não informada'}`,
        idade !== null ? `Aberta há ${idade >= 24 ? `${Math.floor(idade / 12)} anos` : `${idade} meses`} (${fundacao.split('-').reverse().join('/')})` : 'Data de abertura não informada',
        `Porte: ${porte || '-'}${f['receita.simples'] === 'sim' ? ' · Simples' : ''}${f['receita.mei'] === 'sim' ? ' · MEI' : ''}`,
        capital !== null ? `Capital social: ${moeda(capital)}` : '',
        cnae ? `CNAE ${cnae} - ${txt(d.cnae_fiscal_descricao)}` : '',
        socios !== null ? `${socios} sócio(s) no quadro` : '',
      ].filter(Boolean),
    };
  });
}

// ---------- Sintegra / Cadastro Centralizado de Contribuintes (CNPJá, com chave) ----------
// Os sites do Sintegra são um por estado e têm captcha; a consulta passa pelo CNPJá, que lê o CCC (cadastro
// centralizado das Sefaz). API v2 (cnpja.com/docs/api/state-registrations): GET /v2/establishments/{cnpj}
// ?expand=stateRegistry&stateRegistry.states=<UF>, cabeçalho Authorization com a chave. O plano Free (conta grátis)
// dá 100 consultas em tempo real por mês; com maxAge de 30 dias, uma resposta guardada pelo CNPJá serve sem gastar
// consulta em tempo real. Só a UF da solicitação é pedida: cada UF a mais é cobrada à parte.

export const sintegraConfigurado = () => process.env.SINTEGRA_PROVEDOR === 'cnpja' && !!process.env.CNPJA_CHAVE;

export function consultarSintegra(p: Pedido): Promise<ResultadoFonte> {
  const semIe = p.tipo === 'PF' && !p.inscricaoEstadual;
  if (semIe) return rodar('sintegra', true, async () => ({ ok: true, naoSeAplica: true, erro: '', resumo: ['Pessoa física sem inscrição estadual.'], fatores: { 'sintegra.situacao': 'sem_ie' } }));
  return rodar('sintegra', sintegraConfigurado(), async () => {
    const uf = /^[A-Z]{2}$/.test(p.uf.toUpperCase()) ? p.uf.toUpperCase() : 'ORIGIN';
    const caminho = p.tipo === 'PF' ? 'individuals' : 'establishments';
    const q = new URLSearchParams({ expand: 'stateRegistry', 'stateRegistry.states': uf === 'ORIGIN' && p.tipo === 'PF' ? 'ALL' : uf, maxAge: '30d' });
    const { status, dados: d } = await json(`https://api.cnpja.com/v2/${caminho}/${p.doc}?${q}`, { Authorization: process.env.CNPJA_CHAVE ?? '' });
    if (status === 404) return { ok: true, erro: '', resumo: ['Sem cadastro no Sintegra.'], fatores: { 'sintegra.situacao': 'sem_ie' } };
    if (status === 429) throw new Error('Limite de consultas do CNPJá atingido (plano Free: 100 por mês).');
    if (!d) throw new Error(`O Sintegra (CNPJá) respondeu ${status}.`);
    const reg = (d.stateRegistry ?? {}) as Json;
    const regs = (Array.isArray(reg.registrations) ? reg.registrations : []) as Json[];
    const daUf = regs.filter((r) => txt(r.state).toUpperCase() === p.uf.toUpperCase());
    const lista = daUf.length ? daUf : regs;
    const ie = (x: unknown) => txt(x).replace(/\D/g, '');
    const informada = ie(p.inscricaoEstadual);
    if (!lista.length) return { ok: true, erro: '', resumo: [`Nenhuma inscrição estadual em ${p.uf || 'UF de origem'}.`], fatores: { 'sintegra.situacao': 'sem_ie', 'sintegra.ie_confere': informada ? 'nao' : null } };
    const habilitada = lista.some((r) => r.isEnabled === true);
    const restricao = lista.some((r) => r.hasRestriction === true);
    const f: Fatores = {
      'sintegra.situacao': habilitada ? 'habilitada' : 'nao_habilitada',
      'sintegra.ie_confere': informada ? (lista.some((r) => ie(r.number) === informada) ? 'sim' : 'nao') : null,
      'sintegra.restricao': restricao ? 'sim' : 'nao',
    };
    const data = (x: unknown) => txt(x).slice(0, 10).split('-').reverse().join('/');
    return {
      ok: true,
      erro: '',
      fatores: f,
      resumo: [
        ...lista.slice(0, 4).map((r) => `IE ${txt(r.number)} (${txt(r.state)}): ${r.isEnabled ? 'habilitada' : 'NÃO habilitada'}${r.statusDate ? ` desde ${data(r.statusDate)}` : ''}${r.hasRestriction ? ' · com restrição como destinatário' : ''}`),
        reg.updatedAt ? `Lido no CCC em ${data(reg.updatedAt)}` : '',
      ].filter(Boolean),
    };
  });
}

// ---------- Serasa Experian (API REST, contrato JAE dez/2026) ----------
// Credenciais da Experian na Vercel: SERASA_CLIENT_ID e SERASA_CLIENT_SECRET (valor "PREENCHER" = ainda não
// configurado) e SERASA_AMBIENTE (uat = homologação, prod = produção). Cada consulta em produção é cobrada pela Serasa:
// o agente reaproveita uma consulta do mesmo documento feita nos últimos SERASA_REUSO_DIAS dias (agente.ts).
// Relatório: SERASA_RELATORIO_PJ (padrão RELATORIO_AVANCADO_PJ) e recursos opcionais em SERASA_RECURSOS_PJ (lista
// separada por vírgula). Pessoa física só com SERASA_RELATORIO_PF definido.
// A Serasa muda nomes de campos entre relatórios: o mapeamento procura as seções pelo nome (pefin, refin, notary,
// check, judgementFilings, bankrupts, score) em qualquer nível e guarda a resposta crua cortada em `bruto` para
// conferirmos na primeira consulta real. SERASA_PROVEDOR=teste continua gerando dados fictícios fora da produção.

export interface DadosSerasa {
  score: number | null;
  pendenciasQtd: number;
  pendenciasValor: number;
  protestosQtd: number;
  protestosValor: number;
  chequesSemFundo: number;
  acoesJudiciais: number;
  recuperacaoJudicial: boolean;
  limiteSugerido: number | null;
  /** Probabilidade de inadimplência informada com o score (%). */
  probInadimplencia?: number | null;
}

const credencial = (v: string | undefined) => !!v && v.trim() !== '' && v.trim().toUpperCase() !== 'PREENCHER';
const serasaReal = () => credencial(process.env.SERASA_CLIENT_ID) && credencial(process.env.SERASA_CLIENT_SECRET);
const serasaTeste = () => process.env.SERASA_PROVEDOR === 'teste' && process.env.VERCEL_ENV !== 'production';
export const serasaConfigurado = () => serasaReal() || serasaTeste();
export const serasaAmbiente = () => (process.env.SERASA_AMBIENTE?.trim().toLowerCase() === 'prod' ? 'prod' : 'uat');
const serasaBase = () => (serasaAmbiente() === 'prod' ? 'https://api.serasaexperian.com.br' : 'https://uat-api.serasaexperian.com.br');

let tokenSerasa: { valor: string; ate: number; base: string } | null = null;
async function tokenDaSerasa(): Promise<string> {
  const base = serasaBase();
  if (tokenSerasa && tokenSerasa.base === base && tokenSerasa.ate > Date.now() + 60_000) return tokenSerasa.valor;
  const basic = Buffer.from(`${process.env.SERASA_CLIENT_ID!.trim()}:${process.env.SERASA_CLIENT_SECRET!.trim()}`).toString('base64');
  const r = await fetch(`${base}/security/iam/v1/client-identities/login`, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(LIMITE_MS),
  });
  const d = (await r.json().catch(() => null)) as Json | null;
  const valor = txt(d?.accessToken ?? d?.access_token);
  if (!r.ok || !valor) throw new Error(r.status === 401 || r.status === 403 ? 'Serasa recusou as credenciais (confira SERASA_CLIENT_ID, SERASA_CLIENT_SECRET e SERASA_AMBIENTE).' : `Login na Serasa falhou (${r.status}).`);
  const segundos = num(d?.expiresIn ?? d?.expires_in) ?? 3600;
  tokenSerasa = { valor, ate: Date.now() + segundos * 1000, base };
  return valor;
}

/** Todas as ocorrências de chaves com esse nome (sem diferenciar maiúsculas), em qualquer nível. */
function secoes(o: unknown, nomes: string[], achados: unknown[] = []): unknown[] {
  if (Array.isArray(o)) for (const x of o) secoes(x, nomes, achados);
  else if (o && typeof o === 'object')
    for (const [k, v] of Object.entries(o as Json)) {
      if (nomes.includes(k.toLowerCase())) achados.push(v);
      secoes(v, nomes, achados);
    }
  return achados;
}
/** Quantidade e valor de uma seção de negativos: summary.count/balance, ou a lista de ocorrências. */
function somaSecao(o: unknown, nomes: string[]): { qtd: number; valor: number } {
  let qtd = 0;
  let valor = 0;
  for (const s of secoes(o, nomes)) {
    if (!s || typeof s !== 'object') continue;
    const j = s as Json;
    const resumo = (j.summary ?? j.resumo) as Json | undefined;
    if (resumo && typeof resumo === 'object') {
      qtd += num(resumo.count ?? resumo.quantity ?? resumo.quantidade) ?? 0;
      valor += num(resumo.balance ?? resumo.totalValue ?? resumo.amount ?? resumo.valor) ?? 0;
      continue;
    }
    const lista = Object.values(j).find(Array.isArray) as Json[] | undefined;
    if (lista) {
      qtd += lista.length;
      valor += lista.reduce((t, x) => t + (num(x?.amount ?? x?.value ?? x?.valor) ?? 0), 0);
    }
  }
  return { qtd, valor: Math.round(valor * 100) / 100 };
}
function scoreDe(o: unknown): number | null {
  for (const s of secoes(o, ['score', 'scorepj', 'serasascore'])) {
    const n = typeof s === 'object' && s ? num((s as Json).score ?? (s as Json).value ?? (s as Json).pontuacao) : num(s);
    if (n !== null && n >= 0 && n <= 1000) return n;
  }
  return null;
}
/** Limite sugerido: na resposta real (homologação 18/12/2026) vem em optionalFeatures.scores.scoreResponse[], modelo HLC*. */
function limiteModeloHlc(o: unknown): number | null {
  for (const lista of secoes(o, ['scoreresponse'])) {
    if (!Array.isArray(lista)) continue;
    for (const x of lista as Json[]) {
      if (/^HLC/i.test(txt(x?.scoreModel)) || /LIMITE/i.test(txt(x?.message))) {
        const n = num(x?.score);
        if (n !== null && n >= 0) return n;
      }
    }
  }
  return null;
}
/** Probabilidade de inadimplência do score (defaultRate "00075" = 0,75%). */
function inadimplenciaDe(o: unknown): number | null {
  for (const s of secoes(o, ['score'])) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
    const bruto = txt((s as Json).defaultRate);
    if (/^\d+$/.test(bruto)) return Number(bruto) / 100;
  }
  return null;
}
function limiteDe(o: unknown): number | null {
  const hlc = limiteModeloHlc(o);
  if (hlc !== null) return hlc;
  for (const s of secoes(o, ['creditlimit', 'limitecredito', 'limitcredit', 'suggestedlimit', 'recommendedlimit', 'creditlimitrecommendation', 'limitecreditorecomendado'])) {
    const n = typeof s === 'object' && s ? num((s as Json).value ?? (s as Json).amount ?? (s as Json).limit ?? (s as Json).valor) : num(s);
    if (n !== null && n >= 0) return n;
  }
  return null;
}

export function lerRespostaSerasa(d: unknown): DadosSerasa {
  const pefin = somaSecao(d, ['pefin']);
  const refin = somaSecao(d, ['refin']);
  // Dívidas vencidas (collectionRecords) entram junto com Pefin/Refin como pendência financeira.
  const dividas = somaSecao(d, ['collectionrecords']);
  const protestos = somaSecao(d, ['notary', 'protests', 'protestos']);
  const cheques = somaSecao(d, ['check', 'checks', 'ccf']);
  const acoes = somaSecao(d, ['judgementfilings', 'lawsuits', 'acoesjudiciais']);
  const falencias = somaSecao(d, ['bankrupts', 'bankruptcy', 'falencias', 'judicialrecovery']);
  return {
    score: scoreDe(d),
    pendenciasQtd: pefin.qtd + refin.qtd + dividas.qtd,
    pendenciasValor: Math.round((pefin.valor + refin.valor + dividas.valor) * 100) / 100,
    protestosQtd: protestos.qtd,
    protestosValor: protestos.valor,
    chequesSemFundo: cheques.qtd,
    acoesJudiciais: acoes.qtd,
    recuperacaoJudicial: falencias.qtd > 0,
    limiteSugerido: limiteDe(d),
    probInadimplencia: inadimplenciaDe(d),
  };
}

async function consultaSerasaReal(p: Pedido, teste: { relatorio?: string; recursos?: string; semParametros?: boolean } = {}): Promise<{ dados: DadosSerasa; bruto: string } | { naoSeAplica: string }> {
  const relatorioPf = process.env.SERASA_RELATORIO_PF?.trim();
  // CPF não é consultado (decisão de 18/12/2026: a JAE só cadastra empresa e o contrato Serasa é PJ).
  if (p.tipo === 'PF' && !relatorioPf) return { naoSeAplica: 'Pessoa física: CPF não é consultado no Serasa.' };
  const token = await tokenDaSerasa();
  // Score e limite (orientação da Experian, 18/12/2026): optionalFeatures SCORE_POSITIVO e LIMITE_CREDITO, e
  // reportParameters SCORE=H4PJ (em Base64) para o score sair no mesmo modelo da consulta pelo portal.
  // Se o contrato não liberar o limite, a Serasa recusa a transação inteira: aí repete só com o score.
  const relatorio = teste.relatorio || process.env.SERASA_RELATORIO_PJ?.trim() || 'RELATORIO_AVANCADO_PJ';
  const recursos = teste.recursos ?? process.env.SERASA_RECURSOS_PJ?.trim() ?? 'SCORE_POSITIVO,LIMITE_CREDITO';
  const parametros = teste.semParametros ? '' : process.env.SERASA_PARAMETROS_PJ?.trim() ?? Buffer.from(JSON.stringify({ reportParameters: [{ name: 'SCORE', value: 'H4PJ' }] })).toString('base64');
  const montar = (rec: string) =>
    p.tipo === 'PJ'
      ? `${serasaBase()}/credit-services/business-information-report/v1/reports?reportName=${encodeURIComponent(relatorio)}${rec ? `&optionalFeatures=${encodeURIComponent(rec)}` : ''}${parametros ? `&reportParameters=${encodeURIComponent(parametros)}` : ''}`
      : `${serasaBase()}/credit-services/person-information-report/v1/creditreport?reportName=${encodeURIComponent(relatorioPf!)}`;
  const pedir = (u: string) =>
    fetch(u, {
      headers: { Authorization: `Bearer ${token}`, 'X-Document-Id': p.doc.replace(/\D/g, ''), Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(LIMITE_MS),
    });
  let r = await pedir(montar(recursos));
  let corpo = await r.text();
  if (r.status === 401) tokenSerasa = null;
  if (!r.ok && r.status >= 400 && r.status < 500 && r.status !== 401 && /LIMITE_CREDITO/.test(recursos)) {
    const soScore = recursos.split(',').filter((x) => x.trim() !== 'LIMITE_CREDITO').join(',');
    r = await pedir(montar(soScore));
    corpo = await r.text();
  }
  if (!r.ok) throw new Error(`Serasa respondeu ${r.status}: ${corpo.slice(0, 300)}`);
  const d = JSON.parse(corpo) as unknown;
  return { dados: lerRespostaSerasa(d), bruto: corpo.slice(0, 30_000) };
}

/**
 * Homologação (só com SERASA_AMBIENTE=uat): consulta um documento e devolve status, tempo, o que o agente leu e a
 * resposta crua. Usada pela rota de teste para conferir o mapeamento sem passar pelo fluxo da solicitação.
 */
export async function testarSerasaHomologacao(doc: string, tipo: 'PJ' | 'PF', teste: { relatorio?: string; recursos?: string; semParametros?: boolean } = {}) {
  if (serasaAmbiente() !== 'uat') throw new Error('Teste só em homologação.');
  if (!serasaReal()) throw new Error('Credenciais da Serasa não configuradas.');
  const ini = Date.now();
  try {
    const r = await consultaSerasaReal({ tipo, doc, razao: '', uf: '', inscricaoEstadual: '' }, teste);
    if ('naoSeAplica' in r) return { doc, ok: true, ms: Date.now() - ini, aviso: r.naoSeAplica };
    return { doc, ok: true, ms: Date.now() - ini, dados: r.dados, bruto: r.bruto.slice(0, 12_000) };
  } catch (e) {
    return { doc, ok: false, ms: Date.now() - ini, erro: e instanceof Error ? e.message : String(e) };
  }
}

/** Dados fictícios e estáveis por documento: só para ver a tela funcionando sem gastar consulta. */
function serasaFicticio(doc: string): DadosSerasa {
  const h = [...doc].reduce((t, c) => (t * 31 + c.charCodeAt(0)) % 100_003, 7);
  const ruim = h % 5 === 0;
  return {
    score: ruim ? 250 + (h % 200) : 550 + (h % 400),
    pendenciasQtd: ruim ? 1 + (h % 3) : 0,
    pendenciasValor: ruim ? 1500 + (h % 9000) : 0,
    protestosQtd: ruim && h % 2 ? 1 : 0,
    protestosValor: ruim && h % 2 ? 800 : 0,
    chequesSemFundo: 0,
    acoesJudiciais: 0,
    recuperacaoJudicial: false,
    limiteSugerido: null,
  };
}

export function fatoresSerasa(d: DadosSerasa): Fatores {
  return {
    'serasa.score': d.score,
    'serasa.pendencias_qtd': d.pendenciasQtd,
    'serasa.pendencias_valor': d.pendenciasValor,
    'serasa.protestos_qtd': d.protestosQtd,
    'serasa.protestos_valor': d.protestosValor,
    'serasa.cheques_sem_fundo': d.chequesSemFundo,
    'serasa.acoes_judiciais': d.acoesJudiciais,
    'serasa.recuperacao_judicial': d.recuperacaoJudicial ? 'sim' : 'nao',
    'serasa.limite_sugerido': d.limiteSugerido,
    'serasa.prob_inadimplencia': d.probInadimplencia ?? null,
  };
}

export function consultarSerasa(p: Pedido): Promise<ResultadoFonte> {
  return rodar('serasa', serasaConfigurado(), async () => {
    let d: DadosSerasa;
    let bruto: string | undefined;
    let aviso = '';
    if (serasaReal()) {
      const r = await consultaSerasaReal(p);
      if ('naoSeAplica' in r) return { ok: true, naoSeAplica: true, erro: '', resumo: [r.naoSeAplica], fatores: {} };
      d = r.dados;
      bruto = r.bruto;
      if (serasaAmbiente() === 'uat') aviso = 'HOMOLOGAÇÃO: dados de teste da Serasa, não do cliente real';
    } else {
      d = serasaFicticio(p.doc);
      aviso = 'DADOS FICTÍCIOS (modo de teste, sem contrato Serasa)';
    }
    return {
      ok: true,
      erro: '',
      fatores: fatoresSerasa(d),
      bruto,
      resumo: [
        aviso,
        `Score: ${d.score ?? '-'}${d.probInadimplencia != null ? ` (probabilidade de inadimplência ${d.probInadimplencia.toLocaleString('pt-BR')}%)` : ''}`,
        `Pendências (Pefin/Refin): ${d.pendenciasQtd} (${moeda(d.pendenciasValor)})`,
        `Protestos: ${d.protestosQtd} (${moeda(d.protestosValor)})`,
        `Cheques sem fundo: ${d.chequesSemFundo} · Ações judiciais: ${d.acoesJudiciais}`,
        d.recuperacaoJudicial ? 'Em recuperação judicial ou falência' : '',
        d.limiteSugerido !== null ? `Limite sugerido pela Serasa: ${moeda(d.limiteSugerido)}` : '',
      ].filter(Boolean),
    };
  });
}

// ---------- Histórico na JAE (SIG2000, só leitura) ----------

/** "27-01-2025" → milissegundos (meio-dia UTC), ou null. */
const diaSig = (d: unknown) => {
  const m = txt(d).match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1], 12) : null;
};
export const fmtSig = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`;
};
export const DIA = 86_400_000;
/** Pago até 3 dias depois do vencimento conta como em dia (compensação de boleto, fim de semana). */
export const TOLERANCIA_DIAS = 3;

/** Títulos de um cliente no SIG (abertos e pagos) com vencimento nos últimos 24 meses e nos próximos 24. */
export function consultarSig(p: Pedido): Promise<ResultadoFonte> {
  return rodar('sig', sigConfigurado(), async () => {
    const sig = await sessaoSig();
    const cli = await clienteNoSig(p.doc, sig);
    if (!cli) {
      return { ok: true, erro: '', resumo: ['Ainda não é cliente da JAE.'], fatores: { 'sig.ja_cliente': 'nao', 'sig.titulos_abertos_valor': 0, 'sig.titulos_vencidos_valor': 0, 'sig.titulos_vencidos_qtd': 0, 'sig.judicial': 'nao' } };
    }
    const hoje = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate(), 12);
    const linhas: Record<string, unknown>[] = [];
    // Na prática a rota devolve OU os abertos (liquidados=False) OU só os pagos (liquidados=True): conferido em
    // 15/12/2026 com o cliente 31077. Por isso duas consultas.
    for (const liquidados of ['False', 'True']) {
      for (let pagina = 1; pagina <= 5; pagina++) {
        const r = await sig.pagina('financeiro_documentos_a_receber', {
          clienteIni: cli.codigo,
          clienteFim: cli.codigo,
          dataInicio: fmtSig(hoje - 730 * DIA),
          dataFim: fmtSig(hoje + 730 * DIA),
          tipoData: 'vencto',
          liquidados,
          qtde: '2000',
          pagina: String(pagina),
        });
        linhas.push(...r.linhas);
        if (r.brutas < 2000) break;
      }
    }
    const { fatores: f, resumo } = fatoresSig(linhas, hoje);
    f['sig.limite_atual'] = cli.limite ?? null;
    f['sig.bom_pagador'] = bomPagador(f);
    return { ok: true, erro: '', fatores: f, resumo: [`Limite atual no SIG: ${moeda(cli.limite ?? 0)}${f['sig.bom_pagador'] === 'sim' ? ' · bom pagador' : ''}`, `Cliente ${cli.codigo} desde ${cli.cadastro.split('-').reverse().join('/')}${cli.status ? ' (bloqueado ou inativo no SIG)' : ''}`, ...resumo] };
  });
}

/** Fatores do histórico de pagamento a partir dos títulos do SIG (financeiro_documentos_a_receber). Pura: testável. */
/**
 * Bom pagador (18/12/2026): cliente antigo com histórico que sustenta subir o crédito numa nova solicitação.
 * Pelo menos 3 títulos vencidos em 12 meses, 90% ou mais pagos em dia, maior atraso até 15 dias, nada vencido agora e
 * sem cobrança judicial. Sem histórico suficiente: null (nem bom nem ruim).
 */
export function bomPagador(f: Fatores): 'sim' | 'nao' | null {
  const pct = f['sig.pago_em_dia_pct'];
  if (typeof pct !== 'number') return null;
  const ok = pct >= 90 && Number(f['sig.maior_atraso_dias'] ?? 0) <= 15 && Number(f['sig.titulos_vencidos_qtd'] ?? 0) === 0 && f['sig.judicial'] !== 'sim';
  return ok ? 'sim' : 'nao';
}

export function fatoresSig(linhas: Record<string, unknown>[], hoje: number): { fatores: Fatores; resumo: string[] } {
  let abertos = 0, vencidos = 0, vencidosQtd = 0, faturado = 0, judicial = false;
  const atrasos: number[] = [];
  let emDia = 0;
  for (const l of linhas) {
    const valor = num(l.VALOR) ?? 0;
    const saldo = num(l.SALDO) ?? 0;
    const venc = diaSig(l.VENCTO);
    const baixa = diaSig(l.BAIXA);
    const emissao = diaSig(l.EMISSAO);
    if (Number(l.JUDICIAL) === 1) judicial = true;
    if (emissao !== null && emissao >= hoje - 365 * DIA) faturado += valor;
    if (saldo > 0.005) {
      abertos += saldo;
      if (venc !== null && venc < hoje) {
        vencidos += saldo;
        vencidosQtd++;
      }
    }
    // Comportamento de pagamento: títulos que venceram nos últimos 12 meses.
    if (venc === null || venc > hoje || venc < hoje - 365 * DIA) continue;
    const fim = saldo > 0.005 ? hoje : (baixa ?? hoje);
    const atraso = Math.max(0, Math.round((fim - venc) / DIA));
    atrasos.push(atraso);
    if (saldo <= 0.005 && atraso <= TOLERANCIA_DIAS) emDia++;
  }
  const maior = atrasos.length ? Math.max(...atrasos) : 0;
  const medio = atrasos.length ? Math.round(atrasos.reduce((a, b) => a + b, 0) / atrasos.length) : 0;
  const pct = atrasos.length ? Math.round((emDia / atrasos.length) * 100) : null;
  const f: Fatores = {
    'sig.ja_cliente': 'sim',
    'sig.titulos_abertos_valor': Math.round(abertos * 100) / 100,
    'sig.titulos_vencidos_valor': Math.round(vencidos * 100) / 100,
    'sig.titulos_vencidos_qtd': vencidosQtd,
    'sig.maior_atraso_dias': maior,
    'sig.atraso_medio_dias': medio,
    'sig.pago_em_dia_pct': atrasos.length >= 3 ? pct : null,
    'sig.faturado_12m': Math.round(faturado * 100) / 100,
    'sig.judicial': judicial ? 'sim' : 'nao',
  };
  return {
    fatores: f,
    resumo: [
      `Em aberto: ${moeda(abertos)} · vencido: ${moeda(vencidos)} (${vencidosQtd} título(s))`,
      atrasos.length ? `12 meses: ${atrasos.length} título(s), ${pct}% pagos em dia, maior atraso ${maior} dias, médio ${medio}` : 'Nenhum título vencido nos últimos 12 meses',
      `Faturado em 12 meses: ${moeda(faturado)}`,
      judicial ? 'Tem título em cobrança judicial' : '',
    ].filter(Boolean),
  };
}
