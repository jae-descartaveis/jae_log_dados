import type { SupabaseClient } from '@supabase/supabase-js';
import { atualizarEquipePeloWms } from './equipe';

/**
 * Integração com o WMS Nexus (API REST do TOTVS Protheus). Leitura, e a única gravação é enviarNexus (cadastro de
 * endereços do Estoque, 08/12/2026). Regras combinadas em 26/11/2026:
 *  - a conferência do WMS é POR NF (uma linha por nota fiscal), e cada produto traz o horário em que foi lançado;
 *  - os conferentes lançam conforme contam: INÍCIO da contagem = primeiro produto lançado;
 *    FIM = último produto lançado, quando a conferência está CONCLUÍDA (regra de 27/11/2026, igual ao WMS):
 *      - 100% contada: todo produto com a quantidade contada (checked) igual ou maior que a da nota; ou
 *      - finalizada no WMS (algum produto com userFinaliz), mesmo com divergência (linhas a menos).
 *    PARCIAL = contada a menos e sem finalização: contagem em andamento (com início, sem fim), mesmo que todos
 *    os produtos já tenham horário (ex.: NF 319, 1.080 de 8.000 salvos como parcial).
 *    Um item só, bipado e concluído, continua valendo: início = fim;
 *  - acompanhamento (27/11/2026): se a sincronização viu a NF em andamento depois do fim que o WMS informou,
 *    o fim passa a ser o horário em que ela apareceu concluída (o do WMS fica em hora_fim_wms);
 *  - a NF do WMS tem zeros à esquerda ("000217414"); a nossa, não ("217414");
 *  - no carro (recebimento), a contagem vai do primeiro início ao último fim das suas NFs; o fim só aparece
 *    quando todas as NFs que começaram já terminaram;
 *  - os campos de contagem vêm só do WMS (travados para digitação).
 * Sem import de Next: usado pela rota /api/agendamento/wms e pelo robô do GitHub (scripts/agendamento).
 */

const API = 'https://nexustecnologia222840.protheus.cloudtotvs.com.br:10857/rest31';
const EMPRESA = '31';
const FILIAL = '0101';
/** Intervalo mínimo entre duas consultas do mesmo dia (várias telas abertas = uma consulta por minuto). */
export const INTERVALO_MIN_MS = 55_000;
/** Até quantos dias antes a NF contada hoje é procurada em agendamentos de outro dia (carro que atrasou). */
const DIAS_ATRAS = 14;

interface ProdutoWms {
  horaConf?: string;
  userConf?: string;
  userFinaliz?: string;
  /** Quantidade já contada do produto. */
  checked?: number | string;
  /** Quantidade da nota. */
  quantidade?: number | string;
}
interface NfWms {
  NotaFiscal: string;
  Serie: string;
  NomeCliente?: string;
  produtos?: ProdutoWms[];
}

export interface ContagemNF {
  nf: string;
  serie: string;
  inicio: string;
  fim: string;
  produtos: number;
  lancados: number;
  /** Usuários do WMS que lançaram produtos desta NF (conferentes). */
  usuarios: string[];
  /** Nome do fornecedor no WMS. */
  fornecedor: string;
  /** Casada sem certeza de qual NF é qual (notas em branco): usa os horários, mas não grava o número na nota. */
  semGravarNF?: boolean;
}

/** Número da NF só com dígitos e sem zeros à esquerda, para comparar WMS × agendamento. */
export const normalizarNF = (s: string | null | undefined) => String(s ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');

/** Primeira palavra significativa do fornecedor ("GOEDERT LTDA" → "goedert"), para casar WMS × agendamento. */
const chaveFornecedor = (s: string) =>
  (s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .find((p) => p.length >= 3) ?? '');

interface NotaParaCasar {
  id: number;
  nf_numero: string | null;
  fornecedor: string;
  /** Agendamento da nota (regra 4: fornecedor com um único agendamento no dia). */
  agendamento_id?: number;
}

/** Distância de edição (inserções, remoções, trocas e dígitos invertidos) entre dois números de NF. */
export function distanciaNF(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/** Fornecedores iguais pela primeira palavra, aceitando uma letra de diferença (erro de digitação no nome). */
const mesmoFornecedor = (a: string, b: string) => {
  const [x, y] = [chaveFornecedor(a), chaveFornecedor(b)];
  return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 5 && distanciaNF(x, y) <= 1));
};

/** NF digitada parecida com a do WMS: 0 quando um número termina com o outro; senão, a distância de edição. */
const nfProxima = (digitada: string, wms: string) => (digitada.length >= 4 && (wms.endsWith(digitada) || digitada.endsWith(wms)) ? 0 : distanciaNF(digitada, wms));

/**
 * Casa as notas do dia com as NFs do WMS (26/11/2026: NFs sem número ou digitadas errado ficavam sem
 * contagem). Sempre dentro do mesmo fornecedor da agenda:
 *  1) mesmo número de NF. A mesma NF digitada em mais de um agendamento recebe a contagem em todos (30/11/2026,
 *     Unilider 61080 e 90164 com a NF 2414938: puxa nos dois, sem mexer no agendamento);
 *  2) NF digitada errado: a NF do WMS mais próxima do mesmo fornecedor (um número termina com o outro, ex.:
 *     172334 × 1172334, ou até 2 dígitos trocados/faltando/invertidos), só se houver uma única mais próxima;
 *  3) NF não preenchida: sobrou exatamente uma NF do WMS do fornecedor e uma nota sem número dele.
 * Devolve id da nota → NF do WMS. Quem chama grava o número do WMS na nota quando ele difere (corrige a digitação).
 */
export function casarNotas(notas: NotaParaCasar[], contagens: ContagemNF[]): Map<number, ContagemNF> {
  const par = new Map<number, ContagemNF>();
  const usadas = new Set<string>();
  const porNF = new Map(contagens.filter((c) => c.nf).map((c) => [c.nf, c]));
  for (const n of notas) {
    const c = porNF.get(normalizarNF(n.nf_numero));
    if (c) {
      par.set(n.id, c);
      usadas.add(c.nf);
    }
  }
  const sobra = () => ({ ns: notas.filter((n) => !par.has(n.id)), cs: contagens.filter((c) => c.nf && !usadas.has(c.nf)) });
  const casar = (n: NotaParaCasar, c: ContagemNF) => {
    par.set(n.id, c);
    usadas.add(c.nf);
  };
  // 2) e 3) sem usar a mesma NF do WMS duas vezes.
  // 2) digitação: a mais próxima do mesmo fornecedor, com até 2 de distância e sem empate
  for (const n of sobra().ns) {
    const nf = normalizarNF(n.nf_numero);
    if (nf.length < 3) continue;
    const cand = sobra()
      .cs.filter((c) => mesmoFornecedor(n.fornecedor, c.fornecedor))
      .map((c) => ({ c, d: nfProxima(nf, c.nf) }))
      // NF curta (até 5 dígitos) aceita só 1 de diferença, para não confundir notas vizinhas.
      .filter((x) => x.d <= (nf.length >= 6 ? 2 : 1))
      .sort((x, y) => x.d - y.d);
    if (cand.length && (cand.length === 1 || cand[1].d > cand[0].d)) casar(n, cand[0].c);
  }
  // Várias NFs do WMS numa nota só: início da primeira; fim só quando todas terminaram; nf "a+b".
  const juntar = (n: NotaParaCasar, ck: ContagemNF[]) => {
    if (ck.length === 1) return casar(n, { ...ck[0], semGravarNF: true });
    const inicios = ck.map((c) => c.inicio).filter(Boolean).sort();
    const fins = ck.map((c) => c.fim).filter(Boolean).sort();
    par.set(n.id, {
      nf: ck.map((c) => c.nf).join('+'),
      serie: ck[0].serie,
      inicio: inicios[0] ?? '',
      fim: inicios.length && ck.every((c) => c.fim) ? fins[fins.length - 1] : '',
      produtos: ck.reduce((s, c) => s + c.produtos, 0),
      lancados: ck.reduce((s, c) => s + c.lancados, 0),
      usuarios: [...new Set(ck.flatMap((c) => c.usuarios))],
      fornecedor: ck[0].fornecedor,
      semGravarNF: true,
    });
    ck.forEach((c) => usadas.add(c.nf));
  };
  // Distribui NFs do WMS entre notas sem certeza de qual é qual (não grava o número na nota), em QUALQUER
  // combinação de quantidades (02/12/2026, Plastbam: 2 notas em branco e 1 NF em contagem ficava sem casar):
  //  - mesma quantidade: uma para cada, na ordem;
  //  - mais notas que NFs: as primeiras notas recebem uma NF cada; as outras esperam a NF aparecer no WMS;
  //  - mais NFs que notas: uma para cada, e a última nota recebe as NFs que sobram juntas.
  const distribuir = (nk: NotaParaCasar[], ck: ContagemNF[]) => {
    if (!nk.length || !ck.length) return;
    const k = Math.min(nk.length, ck.length);
    for (let i = 0; i < k - 1; i++) casar(nk[i], { ...ck[i], semGravarNF: true });
    if (ck.length > nk.length) juntar(nk[k - 1], ck.slice(k - 1));
    else casar(nk[k - 1], { ...ck[k - 1], semGravarNF: true });
  };
  const porId = (x: NotaParaCasar, y: NotaParaCasar) => x.id - y.id;
  const porNumero = (x: ContagemNF, y: ContagemNF) => Number(x.nf) - Number(y.nf);
  // 3) NF não preenchida, por fornecedor (notas sem número × NFs do WMS que sobraram). Uma e uma: casa e
  //    grava o número na nota. Qualquer outra combinação: distribuir (acima). Ex. de 01/12/2026, Cotia Paper:
  //    1 nota em branco e NFs 48359 e 48360 no WMS: a nota recebe as duas juntas.
  const { ns, cs } = sobra();
  const vazias = ns.filter((n) => !normalizarNF(n.nf_numero));
  const feitas = new Set<number>();
  for (const n of vazias) {
    if (feitas.has(n.id)) continue;
    const nk = vazias.filter((x) => mesmoFornecedor(x.fornecedor, n.fornecedor)).sort(porId);
    nk.forEach((x) => feitas.add(x.id));
    const ck = cs.filter((c) => !usadas.has(c.nf) && mesmoFornecedor(c.fornecedor, n.fornecedor)).sort(porNumero);
    if (!ck.length) continue;
    if (nk.length === 1 && ck.length === 1) casar(n, ck[0]);
    else distribuir(nk, ck);
  }
  // 4) Rede de segurança (02/12/2026): NF do WMS que sobrou (ex.: digitada muito diferente) de um fornecedor
  //    com UM ÚNICO agendamento no dia vai para as notas ainda sem contagem desse agendamento, sem gravar o
  //    número. Nenhuma contagem do WMS fica solta quando dá para saber de qual carro ela é.
  const restantes = contagens.filter((c) => c.nf && !usadas.has(c.nf));
  const agsDoFornecedor = (f: string) => new Set(notas.filter((n) => mesmoFornecedor(n.fornecedor, f)).map((n) => n.agendamento_id ?? n.id));
  const vistos = new Set<string>();
  for (const c of restantes) {
    if (usadas.has(c.nf) || vistos.has(c.nf)) continue;
    const ags = agsDoFornecedor(c.fornecedor);
    const ck = restantes.filter((x) => !usadas.has(x.nf) && mesmoFornecedor(x.fornecedor, c.fornecedor)).sort(porNumero);
    ck.forEach((x) => vistos.add(x.nf));
    if (ags.size !== 1) continue;
    const ag = [...ags][0];
    const nk = notas.filter((n) => (n.agendamento_id ?? n.id) === ag && !par.has(n.id)).sort(porId);
    distribuir(nk, ck);
  }
  return par;
}

/** Início e fim da contagem de cada NF, pela regra acima. */
export function contagensDoWms(lista: NfWms[]): ContagemNF[] {
  return lista.map((n) => {
    const p = n.produtos ?? [];
    const horas = p.map((x) => (x.horaConf ?? '').trim().slice(0, 5)).filter((h) => /^\d{2}:\d{2}$/.test(h)).sort();
    // Concluída = 100% contada ou finalizada no WMS (até com divergência); senão é parcial (em andamento).
    const num = (v: number | string | undefined) => Number(String(v ?? '').replace(',', '.')) || 0;
    const completa = p.length > 0 && p.every((x) => num(x.quantidade) > 0 && num(x.checked) >= num(x.quantidade));
    const finalizada = p.some((x) => (x.userFinaliz ?? '').trim());
    const concluida = completa || finalizada;
    return {
      nf: normalizarNF(n.NotaFiscal),
      serie: n.Serie,
      inicio: horas[0] ?? '',
      fim: horas.length && concluida ? horas[horas.length - 1] : '',
      produtos: p.length,
      lancados: horas.length,
      usuarios: [...new Set(p.map((x) => (x.userConf ?? '').trim()).filter(Boolean))],
      fornecedor: (n.NomeCliente ?? '').trim(),
    };
  });
}

/** Limite de cada chamada ao WMS (o Protheus às vezes trava a conexão). Na tela, menor: a rota tem 30 s. */
const LIMITE_MS = 30_000;
const LIMITE_TELA_MS = 12_000;

/** Robô: 3 tentativas com 5 s e 15 s de espera. Tela: 2 tentativas com 2 s (ela repete a cada minuto). */
export type ModoWms = 'robo' | 'tela';
const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Token salvo em ag_wms_token, se ainda vale por mais de 2 minutos. */
async function tokenSalvo(sb: SupabaseClient): Promise<string | null> {
  const { data } = await sb.from('ag_wms_token').select('token, expira_em').eq('id', 1).maybeSingle();
  return data && new Date(data.expira_em).getTime() - Date.now() > 120_000 ? (data.token as string) : null;
}

/** Token do WMS (vale 1 hora), reaproveitado entre execuções pela tabela ag_wms_token. */
async function token(sb: SupabaseClient, renovar = false, recusado: string | null = null, limiteMs = LIMITE_MS): Promise<string> {
  if (!renovar) {
    const salvo = await tokenSalvo(sb);
    if (salvo && salvo !== recusado) return salvo;
  }
  const usuario = process.env.WMS_USUARIO;
  const senha = process.env.WMS_SENHA;
  if (!usuario || !senha) throw new Error('WMS_USUARIO / WMS_SENHA não configurados.');
  const r = await fetch(`${API}/api/oauth2/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: usuario, password: senha }),
    signal: AbortSignal.timeout(limiteMs),
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!r.ok || !j.access_token) {
    // Robô e telas renovam o login ao mesmo tempo (07/12/2026): se outro já renovou, usa o dele.
    const outro = await tokenSalvo(sb);
    if (outro && outro !== recusado) return outro;
    throw new Error(`Login no WMS recusado (${r.status}).`);
  }
  await sb.from('ag_wms_token').upsert({ id: 1, token: j.access_token, expira_em: new Date(Date.now() + (j.expires_in ?? 3600) * 1000).toISOString() });
  return j.access_token;
}

/**
 * GET numa rota do WMS (só leitura), com o login reaproveitado e as tentativas de 07/12/2026: token recusado (401) →
 * novo login; falha de rede, tempo esgotado ou erro 5xx → espera e tenta de novo (robô: 3 vezes, 5 s e 15 s; tela: 2
 * vezes, 2 s). Erro 4xx que não seja 401 não repete. Empresa e filial entram sozinhas. Usado pela conferência do
 * Agendamento e pelo Mapa de pallets do Estoque (08/12/2026).
 */
export async function getNexus(
  sb: SupabaseClient,
  caminho: string,
  params: Record<string, string>,
  opcoes: { modo?: ModoWms; limiteMs?: number } = {},
): Promise<unknown> {
  const modo = opcoes.modo ?? 'robo';
  const tentativas = modo === 'robo' ? 3 : 2;
  const limiteMs = opcoes.limiteMs ?? (modo === 'robo' ? LIMITE_MS : LIMITE_TELA_MS);
  const url = `${API}/${caminho}?${new URLSearchParams({ empresa: EMPRESA, filial: FILIAL, ...params })}`;
  let renovar = false;
  let recusado: string | null = null;
  let ultimoErro = 'Erro ao consultar o WMS.';
  for (let tentativa = 1; tentativa <= tentativas; tentativa++) {
    if (tentativa > 1) await esperar(modo === 'tela' ? 2_000 : tentativa === 2 ? 5_000 : 15_000);
    try {
      const t = await token(sb, renovar, recusado, limiteMs);
      const r = await fetch(url, { headers: { Authorization: `Bearer ${t}` }, cache: 'no-store', signal: AbortSignal.timeout(limiteMs) });
      if (r.status === 401) {
        renovar = true;
        recusado = t;
        ultimoErro = 'WMS recusou o login (401).';
        continue;
      }
      if (r.status >= 500) {
        ultimoErro = `WMS respondeu ${r.status}.`;
        continue;
      }
      if (!r.ok) throw Object.assign(new Error(`WMS respondeu ${r.status}.`), { definitivo: true });
      return await r.json().catch(() => null);
    } catch (e) {
      if ((e as { definitivo?: boolean }).definitivo) throw e;
      const msg = e instanceof Error ? (e.name === 'TimeoutError' ? `WMS não respondeu em ${limiteMs / 1000} s` : e.message) : String(e);
      ultimoErro = msg;
    }
  }
  throw new Error(`${ultimoErro} (${tentativas} tentativas)`);
}

/**
 * GRAVAÇÃO no WMS (08/12/2026; hoje só o cadastro de endereços do Estoque, autorizado pelo usuário). Uma tentativa
 * só: repete apenas se o login venceu (401), para nunca gravar em dobro. Empresa e filial vão na URL.
 */
export async function enviarNexus(sb: SupabaseClient, caminho: string, metodo: 'POST' | 'PUT', corpo: unknown, limiteMs = 30_000): Promise<unknown> {
  const url = `${API}/${caminho}?${new URLSearchParams({ empresa: EMPRESA, filial: FILIAL })}`;
  let t = await token(sb, false, null, limiteMs);
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    const r = await fetch(url, {
      method: metodo,
      headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
      cache: 'no-store',
      signal: AbortSignal.timeout(limiteMs),
    });
    const j = await r.json().catch(() => null);
    if (r.status === 401 && tentativa === 1) {
      t = await token(sb, true, t, limiteMs);
      continue;
    }
    if (!r.ok) {
      const o = (j ?? {}) as Record<string, unknown>;
      const msg = [o.errorMessage, o.message, o.mensagem, o.detail, o.error].find((x) => typeof x === 'string' && x.trim());
      throw new Error(`WMS respondeu ${r.status}${msg ? `: ${String(msg).trim()}` : ''}.`);
    }
    return j;
  }
  throw new Error('WMS recusou o login (401).');
}

/** Conferências de NF de entrada de um dia (AAAA-MM-DD), com as tentativas de getNexus. */
export async function consultarWms(sb: SupabaseClient, dia: string, modo: ModoWms = 'robo'): Promise<NfWms[]> {
  const d = dia.replace(/-/g, '');
  const j = await getNexus(sb, 'conferencia_nf_entrada/status', { dataIni: d, dataFim: d }, { modo });
  return Array.isArray(j) ? (j as NfWms[]) : [];
}

export interface ResultadoSincronizacao {
  dia: string;
  executadoEm: string;
  /** true = não consultou agora (houve consulta há menos de um minuto); os números são da última. */
  pulado: boolean;
  ok: boolean;
  nfsWms: number;
  nfsCasadas: number;
  /** Notas e recebimentos alterados nesta execução (0 = nada mudou). */
  atualizadas: number;
  erro: string | null;
}

interface NotaBanco {
  id: number;
  agendamento_id: number;
  nf_numero: string | null;
  hora_inicio_contagem: string;
  hora_fim_contagem: string;
  wms_andamento_em: string | null;
  hora_fim_wms: string;
}

/** Hora 'HH:MM' em São Paulo de um instante ISO. */
const horaSP = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false });

/**
 * Consulta o WMS e grava início/fim da contagem nas notas do dia e no recebimento de cada carro.
 * `sb` precisa da chave secreta (grava nas tabelas ag_* sem passar pelo papel do usuário).
 */
export async function sincronizarWms(sb: SupabaseClient, dia: string, opcoes: { forcar?: boolean; modo?: ModoWms } = {}): Promise<ResultadoSincronizacao> {
  const { data: ultima } = await sb.from('ag_wms_sincronizacao').select('*').eq('dia', dia).maybeSingle();
  if (!opcoes.forcar && ultima && Date.now() - new Date(ultima.executado_em).getTime() < INTERVALO_MIN_MS) {
    return { dia, executadoEm: ultima.executado_em, pulado: true, ok: ultima.ok, nfsWms: ultima.nfs_wms, nfsCasadas: ultima.nfs_casadas, atualizadas: 0, erro: ultima.erro };
  }
  const agora = new Date().toISOString();
  // Marca antes de consultar: outra tela que chegar junto já pula.
  await sb.from('ag_wms_sincronizacao').upsert({ dia, executado_em: agora, ok: ultima?.ok ?? true, nfs_wms: ultima?.nfs_wms ?? 0, nfs_casadas: ultima?.nfs_casadas ?? 0, erro: ultima?.erro ?? null });

  try {
    const contagens = contagensDoWms(await consultarWms(sb, dia, opcoes.modo));
    const porNF = new Map(contagens.filter((c) => c.nf).map((c) => [c.nf, c]));

    const { data: ags, error: e1 } = await sb.from('ag_agendamentos').select('id, data_agenda, tipo_carga, local, estado, fornecedor').eq('data_agenda', dia).neq('estado', 'cancelado');
    if (e1) throw new Error(e1.message);
    const ids = (ags ?? []).map((a) => Number(a.id));
    const [{ data: notas, error: e2 }, { data: recs, error: e3 }] = ids.length
      ? await Promise.all([
          sb.from('ag_notas').select('id, agendamento_id, nf_numero, hora_inicio_contagem, hora_fim_contagem, wms_andamento_em, hora_fim_wms').in('agendamento_id', ids),
          sb.from('ag_recebimentos').select('agendamento_id, hora_inicio_contagem, hora_fim_contagem').in('agendamento_id', ids),
        ])
      : [{ data: [], error: null }, { data: [], error: null }];
    if (e2) throw new Error(e2.message);
    if (e3) throw new Error(e3.message);

    let atualizadas = 0;
    const casadas = new Set<string>();
    const notasPor = new Map<number, NotaBanco[]>();
    const fornecedorAg = new Map((ags ?? []).map((a) => [Number(a.id), a.fornecedor as string]));
    const pares = casarNotas(
      ((notas ?? []) as NotaBanco[]).map((n) => ({ id: n.id, nf_numero: n.nf_numero, fornecedor: fornecedorAg.get(n.agendamento_id) ?? '', agendamento_id: n.agendamento_id })),
      contagens,
    );

    // Carro agendado num dia e contado em outro (02/12/2026: Medix agendada 23/11 e contada 24/11; Sendas 25/11 →
    // 30/11): NF do WMS que sobrou procura a MESMA NF em agendamentos dos últimos dias ainda sem contagem
    // encerrada. Só número exato; o início que já existir na nota é mantido.
    const usadasHoje = new Set([...pares.values()].flatMap((c) => c.nf.split('+')));
    const sobrando = new Map(contagens.filter((c) => c.nf && !usadasHoje.has(c.nf)).map((c) => [c.nf, c]));
    if (sobrando.size) {
      const d0 = new Date(Date.parse(`${dia}T12:00:00Z`) - DIAS_ATRAS * 86_400_000).toISOString().slice(0, 10);
      const { data: agsAnt, error: e4 } = await sb
        .from('ag_agendamentos')
        .select('id, data_agenda, tipo_carga, local, estado, fornecedor')
        .gte('data_agenda', d0)
        .lt('data_agenda', dia)
        .neq('estado', 'cancelado');
      if (e4) throw new Error(e4.message);
      const idsAnt = (agsAnt ?? []).map((a) => Number(a.id));
      if (idsAnt.length) {
        const [{ data: nAnt, error: e5 }, { data: rAnt, error: e6 }] = await Promise.all([
          sb.from('ag_notas').select('id, agendamento_id, nf_numero, hora_inicio_contagem, hora_fim_contagem, wms_andamento_em, hora_fim_wms').in('agendamento_id', idsAnt),
          sb.from('ag_recebimentos').select('agendamento_id, hora_inicio_contagem, hora_fim_contagem').in('agendamento_id', idsAnt),
        ]);
        if (e5) throw new Error(e5.message);
        if (e6) throw new Error(e6.message);
        const achadas = ((nAnt ?? []) as NotaBanco[]).filter((n) => !n.hora_fim_contagem && sobrando.has(normalizarNF(n.nf_numero)));
        const agsAchados = new Set(achadas.map((n) => n.agendamento_id));
        for (const n of achadas) {
          const c = sobrando.get(normalizarNF(n.nf_numero))!;
          pares.set(n.id, { ...c, inicio: n.hora_inicio_contagem || c.inicio, semGravarNF: true });
        }
        // Entram no processamento as notas e o recebimento desses agendamentos (o carro é recalculado).
        for (const a of (agsAnt ?? []).filter((x) => agsAchados.has(Number(x.id)))) {
          ags!.push(a);
          fornecedorAg.set(Number(a.id), a.fornecedor as string);
        }
        (notas as NotaBanco[]).push(...((nAnt ?? []) as NotaBanco[]).filter((n) => agsAchados.has(n.agendamento_id)));
        (recs as { agendamento_id: number; hora_inicio_contagem: string; hora_fim_contagem: string }[]).push(...(rAnt ?? []).filter((r) => agsAchados.has(Number(r.agendamento_id))));
      }
    }
    // NF do WMS → agendamento do dia (para a equipe saber em qual recebimento cada conferente está).
    const agDaNF = new Map<string, number>();
    for (const n of (notas ?? []) as NotaBanco[]) {
      const c = pares.get(n.id);
      if (c) {
        // NFs juntas numa nota só (regra 3c) vêm como "48359+48360".
        for (const nf of c.nf.split('+')) {
          casadas.add(nf);
          agDaNF.set(nf, n.agendamento_id);
        }
        // NF não preenchida ou digitada errado no agendamento: grava o número que está no WMS.
        const corrigirNF = !c.semGravarNF && normalizarNF(n.nf_numero) !== c.nf;
        // Acompanhamento (27/11/2026): se o sistema viu a conferência em andamento DEPOIS do fim que o WMS
        // informou (ex.: ANIN, fim 09:07 visto em andamento até 12h), o fim é quando ela apareceu concluída.
        const emAndamento = Boolean(c.inicio && !c.fim);
        const vistoAndamento = n.wms_andamento_em ? horaSP(n.wms_andamento_em) : '';
        let fim = c.fim;
        if (c.fim && vistoAndamento && c.fim < vistoAndamento) fim = n.hora_fim_contagem && n.hora_fim_contagem >= vistoAndamento ? n.hora_fim_contagem : horaSP(agora);
        const fimWms = c.fim && fim !== c.fim ? c.fim : '';
        if (corrigirNF || emAndamento || c.inicio !== n.hora_inicio_contagem || fim !== n.hora_fim_contagem || fimWms !== (n.hora_fim_wms ?? '')) {
          const { error } = await sb
            .from('ag_notas')
            .update({
              hora_inicio_contagem: c.inicio,
              hora_fim_contagem: fim,
              hora_fim_wms: fimWms,
              ...(emAndamento ? { wms_andamento_em: agora } : {}),
              ...(fim !== n.hora_fim_contagem || c.inicio !== n.hora_inicio_contagem || corrigirNF ? { wms_em: agora } : {}),
              ...(corrigirNF ? { nf_numero: c.nf } : {}),
            })
            .eq('id', n.id);
          if (error) throw new Error(error.message);
          if (fim !== n.hora_fim_contagem || c.inicio !== n.hora_inicio_contagem) atualizadas++;
          n.hora_inicio_contagem = c.inicio;
          n.hora_fim_contagem = fim;
        }
      }
      notasPor.set(n.agendamento_id, [...(notasPor.get(n.agendamento_id) ?? []), n]);
    }
    const contagemTerminada = new Map<number, boolean>();

    // Carro: primeiro início e último fim das NFs. Fim só quando terminaram todas as que começaram E todas as
    // que já estão no WMS (27/11/2026, Unilider: uma NF contada e outra no WMS sem contagem não é carro contado).
    const recPor = new Map((recs ?? []).map((r) => [Number(r.agendamento_id), r]));
    for (const a of ags ?? []) {
      const todas = notasPor.get(Number(a.id)) ?? [];
      const ns = todas.filter((n) => n.hora_inicio_contagem);
      if (!ns.length) continue;
      const inicio = ns.map((n) => n.hora_inicio_contagem).sort()[0];
      const pendentes = todas.filter((n) => (n.hora_inicio_contagem || pares.has(n.id)) && !n.hora_fim_contagem);
      const fim = pendentes.length ? '' : ns.map((n) => n.hora_fim_contagem).sort().at(-1)!;
      contagemTerminada.set(Number(a.id), Boolean(fim));
      const r = recPor.get(Number(a.id));
      if (r && r.hora_inicio_contagem === inicio && r.hora_fim_contagem === fim) continue;
      const { error } = r
        ? await sb.from('ag_recebimentos').update({ hora_inicio_contagem: inicio, hora_fim_contagem: fim }).eq('agendamento_id', a.id)
        : await sb.from('ag_recebimentos').insert({ agendamento_id: a.id, data: a.data_agenda, tipo_carga: a.tipo_carga, local: a.local, hora_inicio_contagem: inicio, hora_fim_contagem: fim });
      if (error) throw new Error(error.message);
      atualizadas++;
    }

    // Equipe (26/11/2026): só no dia de hoje, quem está numa conferência iniciada passa a "conferindo".
    if (dia === new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })) {
      atualizadas += await atualizarEquipePeloWms(
        sb,
        dia,
        contagens.filter((c) => c.nf && c.inicio).map((c) => {
          const ag = agDaNF.get(c.nf) ?? null;
          return { nf: c.nf, fornecedor: (ag && fornecedorAg.get(ag)) || c.fornecedor, agendamentoId: ag, usuarios: c.usuarios, terminou: Boolean(c.fim) };
        }),
        contagemTerminada,
      );
    }

    const res = { dia, executado_em: agora, ok: true, nfs_wms: porNF.size, nfs_casadas: casadas.size, erro: null };
    await sb.from('ag_wms_sincronizacao').upsert(res);
    return { dia, executadoEm: agora, pulado: false, ok: true, nfsWms: porNF.size, nfsCasadas: casadas.size, atualizadas, erro: null };
  } catch (e) {
    const erro = e instanceof Error ? e.message : 'Erro ao consultar o WMS.';
    await sb.from('ag_wms_sincronizacao').upsert({ dia, executado_em: agora, ok: false, nfs_wms: ultima?.nfs_wms ?? 0, nfs_casadas: ultima?.nfs_casadas ?? 0, erro });
    // Último erro do dia, que o sucesso seguinte não apaga (migração 0044; sem ela, o update falha e é ignorado).
    await sb.from('ag_wms_sincronizacao').update({ ultimo_erro: erro, ultimo_erro_em: agora }).eq('dia', dia);
    return { dia, executadoEm: agora, pulado: false, ok: false, nfsWms: ultima?.nfs_wms ?? 0, nfsCasadas: ultima?.nfs_casadas ?? 0, atualizadas: 0, erro };
  }
}
