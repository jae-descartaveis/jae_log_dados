import 'server-only';
import { sessaoSig, sigConfigurado, type SessaoSig } from '@/lib/comum/sig2000';

/**
 * Cadastro de Clientes (14/12/2026): consultas externas, só no servidor.
 * - CNPJ e CEP na BrasilAPI (base pública da Receita e dos Correios, sem chave), para a Nova solicitação vir
 *   preenchida igual à Receita, que é o que o SIG espera. Se a BrasilAPI falhar, o CNPJ vai na minhareceita.org
 *   (mesma base e mesmos campos). As duas recusam (403) chamada sem User-Agent: sempre mandar o UA abaixo.
 * - Cliente no SIG2000 pelo CNPJ/CPF: avisa se já é cliente e dá baixa automática depois da aprovação.
 */

const BRASILAPI = 'https://brasilapi.com.br/api';
const MINHA_RECEITA = 'https://minhareceita.org';
const LIMITE_MS = 8_000;
const CABECALHOS = { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; JAE-Cadastro/1.0)' };

/** Campos da Nova solicitação que a consulta preenche. Vazio = a fonte não informou. */
export interface DadosReceita {
  razao: string;
  fantasia: string;
  fundacao: string; // AAAA-MM-DD
  cep: string;
  logradouro: string;
  endereco_numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  telefone: string;
  email_cliente: string;
  cnae: string;
  situacao_receita: string;
}

type Json = Record<string, unknown>;
const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());

async function buscarJson(url: string): Promise<{ status: number; dados: Json | null }> {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(LIMITE_MS), headers: CABECALHOS });
  if (!r.ok) return { status: r.status, dados: null };
  return { status: r.status, dados: (await r.json()) as Json };
}

const SITUACAO: Record<string, string> = { '1': 'NULA', '2': 'ATIVA', '3': 'SUSPENSA', '4': 'INAPTA', '8': 'BAIXADA' };

/** Telefone da Receita ("2197541399") → "21 97541399", como o SIG mostra. */
const telefone = (t: string) => (t.length >= 10 ? `${t.slice(0, 2)} ${t.slice(2)}` : t);

export async function consultarCnpj(cnpj: string): Promise<{ ok: true; dados: DadosReceita } | { ok: false; erro: string }> {
  const doc = cnpj.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (doc.length !== 14) return { ok: false, erro: 'Digite o CNPJ completo (14 caracteres).' };
  try {
    let { status, dados: d } = await buscarJson(`${BRASILAPI}/cnpj/v1/${doc}`).catch(() => ({ status: 0, dados: null as Json | null }));
    // Reserva: a BrasilAPI fora do ar ou bloqueando. 404 dela é "não existe" e vale como resposta.
    if (!d && status !== 404 && status !== 400) ({ status, dados: d } = await buscarJson(`${MINHA_RECEITA}/${doc}`));
    if (status === 404 || status === 400) return { ok: false, erro: 'CNPJ não encontrado na Receita. Confira os números ou preencha à mão.' };
    if (!d) return { ok: false, erro: 'A consulta da Receita não respondeu agora. Preencha à mão ou tente de novo.' };
    const tipoLog = txt(d.descricao_tipo_de_logradouro);
    const log = txt(d.logradouro);
    return {
      ok: true,
      dados: {
        razao: txt(d.razao_social),
        fantasia: txt(d.nome_fantasia),
        fundacao: txt(d.data_inicio_atividade).slice(0, 10),
        cep: txt(d.cep).replace(/\D/g, ''),
        logradouro: tipoLog && !log.toUpperCase().startsWith(tipoLog.toUpperCase()) ? `${tipoLog} ${log}` : log,
        endereco_numero: txt(d.numero),
        complemento: txt(d.complemento),
        bairro: txt(d.bairro),
        cidade: txt(d.municipio),
        uf: txt(d.uf),
        telefone: telefone(txt(d.ddd_telefone_1).replace(/\D/g, '')),
        email_cliente: txt(d.email).toLowerCase(),
        cnae: [txt(d.cnae_fiscal), txt(d.cnae_fiscal_descricao)].filter(Boolean).join(' - '),
        situacao_receita: txt(d.descricao_situacao_cadastral) || SITUACAO[txt(d.situacao_cadastral)] || '',
      },
    };
  } catch {
    return { ok: false, erro: 'A consulta da Receita não respondeu agora. Preencha à mão ou tente de novo.' };
  }
}

export async function consultarCep(cep: string): Promise<{ ok: true; dados: Pick<DadosReceita, 'cep' | 'logradouro' | 'bairro' | 'cidade' | 'uf'> } | { ok: false; erro: string }> {
  const c = cep.replace(/\D/g, '');
  if (c.length !== 8) return { ok: false, erro: 'O CEP deve ter 8 números.' };
  try {
    const { status, dados: d } = await buscarJson(`${BRASILAPI}/cep/v2/${c}`).catch(() => ({ status: 0, dados: null as Json | null }));
    if (d) return { ok: true, dados: { cep: c, logradouro: txt(d.street), bairro: txt(d.neighborhood), cidade: txt(d.city), uf: txt(d.state) } };
    if (status === 404 || status === 400) return { ok: false, erro: 'CEP não encontrado. Confira os números ou preencha à mão.' };
    // Reserva: ViaCEP (responde 200 com { erro: true } quando o CEP não existe).
    const { dados: v } = await buscarJson(`https://viacep.com.br/ws/${c}/json/`);
    if (!v || v.erro) return { ok: false, erro: 'CEP não encontrado. Confira os números ou preencha à mão.' };
    return { ok: true, dados: { cep: c, logradouro: txt(v.logradouro), bairro: txt(v.bairro), cidade: txt(v.localidade), uf: txt(v.uf) } };
  } catch {
    return { ok: false, erro: 'A consulta do CEP não respondeu agora. Preencha à mão ou tente de novo.' };
  }
}

/** Cliente da empresa 1 no SIG2000 com este CNPJ/CPF. */
export interface ClienteSig {
  codigo: string;
  razao: string;
  /** Data do cadastro no SIG, AAAA-MM-DD. */
  cadastro: string;
  /** 0 = normal (como o SIG devolve). */
  status: number;
  /** Limite de crédito atual no SIG (R$). */
  limite?: number;
  /** Vendedor do cliente no SIG: código e, quando a lista do SIG responde, o nome ("242 - REGIANEK"). */
  vendedor: string;
}

const soLetrasNumeros = (d: string) => d.replace(/[^0-9A-Za-z]/g, '').toUpperCase();

/** "06-01-2025" → "2025-01-06". */
const dataSig = (d: string) => {
  const m = d.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
};

/** Procura o CNPJ/CPF no SIG. null = não é cliente. Lança erro se o SIG não responder. */
export async function clienteNoSig(doc: string, sessao?: SessaoSig): Promise<ClienteSig | null> {
  if (!sigConfigurado()) throw new Error('SIG2000 não configurado.');
  const alvo = soLetrasNumeros(doc);
  const sig = sessao ?? (await sessaoSig());
  const linhas = await sig.consultar('clientes_buscar', { cliCgccpf: alvo });
  const achados = linhas
    .filter((l) => soLetrasNumeros(txt(l.CLI_CGCCPF)) === alvo)
    .map((l) => ({ codigo: txt(l.CLI_COD), razao: txt(l.CLI_RAZ), cadastro: dataSig(txt(l.DAT_CAD)), status: Number(l.CLI_STATUS) || 0, vendedor: txt(l.VEN_COD), limite: Number(l.LIMITECRED) || 0 }))
    // Mais de um cadastro com o mesmo documento: vale o mais recente.
    .sort((a, b) => b.cadastro.localeCompare(a.cadastro));
  const achado = achados[0] ?? null;
  // Nome do vendedor pela lista do SIG (guardada 6 h); sem resposta fica só o código.
  if (achado?.vendedor) {
    const nome = (await vendedoresSig(4000)).find((v) => String(v.codigo) === achado.vendedor)?.nome;
    if (nome) achado.vendedor = `${achado.vendedor} - ${nome}`;
  }
  return achado;
}

/** Rejeita se `p` demorar mais que `ms` (consulta externa não pode travar a tela). */
export function comLimite<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('O SIG2000 demorou para responder.')), ms))]);
}

export interface VendedorSig {
  codigo: number;
  nome: string;
}

// A lista de vendedores do SIG muda pouco: guarda por 6 h na memória do servidor.
let vendedoresCache: { em: number; lista: VendedorSig[] } | null = null;

/** Vendedores do SIG (VEN_COD e nome), para o código do vendedor na aprovação. Lista vazia se o SIG não responder. */
export async function vendedoresSig(ms = 6000): Promise<VendedorSig[]> {
  if (vendedoresCache && Date.now() - vendedoresCache.em < 6 * 3600_000) return vendedoresCache.lista;
  if (!sigConfigurado()) return [];
  try {
    const sig = await comLimite(sessaoSig(), ms);
    const linhas = await comLimite(sig.consultar('clientes_vendedores'), ms);
    const lista = linhas
      .map((l) => ({ codigo: Number(l.VEN_COD), nome: String(l.VEN_NOME ?? '').trim() }))
      .filter((v) => Number.isInteger(v.codigo) && v.codigo > 0)
      .sort((a, b) => a.codigo - b.codigo);
    if (lista.length) vendedoresCache = { em: Date.now(), lista };
    return lista;
  } catch {
    return [];
  }
}
