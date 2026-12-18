import 'server-only';

/**
 * Acesso ao ERP SIG2000 (04/12/2026), só no servidor.
 *
 * Por ora pelo servidor MCP do SIG2000 (SIG2000_MCP_URL, com a chave na própria URL), que embrulha as rotas REST do
 * IntegradorERP (/estoques, /notas/entrada, /produtos...). É um improviso: quando chegar a API REST, só este arquivo
 * muda e o resto do sistema continua chamando `sessaoSig()` / `sig.consultar()` do mesmo jeito.
 *
 * As consultas trazem todas as empresas liberadas para a chave; o sistema usa só a empresa 1 (EMPRESA_SIG).
 */

export const EMPRESA_SIG = 1;
export const ALMOXARIFADO_SIG = 'AMC';

const VERSAO = '2025-06-18';
// Uma página de vendas de um mês inteiro chega a levar ~30 s no SIG.
const LIMITE_MS = 120_000;

export type LinhaSig = Record<string, unknown>;

export interface SessaoSig {
  /** Chama uma ferramenta (rota) do SIG2000 e devolve as linhas, já filtradas para a empresa 1. */
  consultar(ferramenta: string, args?: Record<string, string>): Promise<LinhaSig[]>;
  /** Uma página: as linhas da empresa 1 e quantas linhas a rota devolveu antes do filtro (para saber se há mais). */
  pagina(ferramenta: string, args?: Record<string, string>): Promise<{ linhas: LinhaSig[]; brutas: number }>;
}

export const sigConfigurado = () => !!process.env.SIG2000_MCP_URL;

async function postar(url: string, corpo: unknown, sessao?: string) {
  const r = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': VERSAO,
      ...(sessao ? { 'mcp-session-id': sessao } : {}),
    },
    body: JSON.stringify(corpo),
    cache: 'no-store',
    signal: AbortSignal.timeout(LIMITE_MS),
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`SIG2000 respondeu ${r.status}: ${texto.slice(0, 200)}`);
  return { r, texto };
}

/** Resposta JSON-RPC: JSON puro ou um evento SSE ("data: {...}"). */
function lerRpc(texto: string): { result?: { isError?: boolean; content?: { type: string; text?: string }[] }; error?: { message?: string } } {
  const t = texto.trim();
  if (t.startsWith('{')) return JSON.parse(t);
  const dados = t
    .split(/\r?\n/)
    .filter((l) => l.startsWith('data:'))
    .map((l) => l.slice(5).trim())
    .join('');
  return JSON.parse(dados);
}

/** Abre uma sessão no SIG2000. Uma sessão serve para várias consultas seguidas (ex.: todos os itens de uma nota). */
export async function sessaoSig(opcoes: { todasEmpresas?: boolean } = {}): Promise<SessaoSig> {
  const url = process.env.SIG2000_MCP_URL;
  if (!url) throw new Error('SIG2000 não configurado (SIG2000_MCP_URL).');
  const ini = await postar(url, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: VERSAO, capabilities: {}, clientInfo: { name: 'jae-sistemas', version: '1' } },
  });
  const sessao = ini.r.headers.get('mcp-session-id') ?? undefined;
  await postar(url, { jsonrpc: '2.0', method: 'notifications/initialized' }, sessao);
  let id = 1;
  const pagina: SessaoSig['pagina'] = async (ferramenta, args = {}) => {
    const { texto } = await postar(url, { jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: ferramenta, arguments: args } }, sessao);
    const rpc = lerRpc(texto);
    // Página depois da última: a API responde HTTP 400 "Página acima do limite" em vez de uma lista vazia (acontece
    // quando o total é múltiplo exato do tamanho da página). É fim da lista, não erro.
    const fimDaLista = (msg: string) => Number(args.pagina) > 1 && /acima do limite/i.test(msg);
    if (rpc.error && fimDaLista(rpc.error.message ?? '')) return { linhas: [], brutas: 0 };
    if (rpc.error) throw new Error(`SIG2000 (${ferramenta}): ${rpc.error.message ?? 'erro'}`);
    const conteudo = rpc.result?.content?.find((c) => c.type === 'text')?.text ?? '[]';
    if (rpc.result?.isError && fimDaLista(conteudo)) return { linhas: [], brutas: 0 };
    if (rpc.result?.isError) throw new Error(`SIG2000 (${ferramenta}): ${conteudo.slice(0, 200)}`);
    let linhas: unknown;
    try {
      linhas = JSON.parse(conteudo);
    } catch {
      // Sem resultado a rota responde com texto ("nenhum registro..."), não com uma lista.
      return { linhas: [], brutas: 0 };
    }
    if (!Array.isArray(linhas)) return { linhas: [], brutas: 0 };
    return { linhas: (linhas as LinhaSig[]).filter((l) => opcoes.todasEmpresas || l.EMP_COD === undefined || Number(l.EMP_COD) === EMPRESA_SIG), brutas: linhas.length };
  };
  return { pagina, consultar: async (ferramenta, args) => (await pagina(ferramenta, args)).linhas };
}

/** Executa `fn` sobre a lista com no máximo `n` chamadas ao mesmo tempo. */
export async function emLotes<T, R>(lista: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const saida: R[] = new Array(lista.length);
  let prox = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, lista.length) }, async () => {
      while (prox < lista.length) {
        const i = prox++;
        saida[i] = await fn(lista[i]);
      }
    }),
  );
  return saida;
}
