/**
 * Vendas (11/12/2026): regras de negócio puras, as mesmas para o Painel e a Parcial (sem acesso ao banco aqui).
 * Origem: os artefatos "Vendas · Jae Descartáveis" e "Parcial de Vendas JAE". Regras em docs/vendas/REGRAS.md.
 */

export type Cat = 'S' | 'P';
export type Recorte = 'T' | Cat;
export const NOME_RECORTE: Record<Recorte, string> = { T: 'Total', P: 'Papel', S: 'Padrão' };
export const NOME_RECORTE_LONGO: Record<Recorte, string> = { T: 'Total', P: 'Papel (Chamex)', S: 'Padrão (sem Chamex)' };

/** Vendedora fora da planilha de equipes. */
export const NAO_CADASTRADA = 'NÃO CADASTRADA';
/** Gerências com aba própria, nesta ordem (as outras aparecem só na Geral). */
export const GERENCIAS_COM_ABA = ['ANDRESSA', 'NOBRE', 'LISANDRA'];
/** Ordem das gerências nas tabelas. */
export const ORDEM_GERENCIAS = ['ANDRESSA', 'NOBRE', 'LISANDRA', 'PROJETO PAPEL', 'EMPRESA', 'SEM GERÊNCIA', NAO_CADASTRADA];
/** Botões da aba Supervisoras: [gerência, supervisão, nome exibido]. */
export const SUPERVISOES_COM_ABA: [string, string, string][] = [
  ['ANDRESSA', 'VIVIANE', 'Viviane'],
  ['ANDRESSA', 'JAQUELINEO', 'Jaqueline'],
  ['NOBRE', 'VANESSA', 'Vanessa'],
  ['ANDRESSA', 'BRUNAC', 'Bruna'],
];
/** Ticket médio só na aba destas gerências (pedido de 26/11/2026 no artefato). */
export const GERENCIAS_COM_TICKET = ['ANDRESSA'];
/** Observação mostrada na aba da gerência. */
export const OBS_GERENCIA: Record<string, string> = {
  LISANDRA:
    'AMARIA2 (ANAMARIA2 no SIG) refere-se a um cliente específico (NOVA RODOVIA) e não conta para a meta da gerente Lisandra. A linha aparece nesta aba só para acompanhamento, fora do total da gerência; a venda entra apenas no total geral da empresa.',
};
/** Recuperado = comprou antes, mas não nos últimos N meses antes do mês do painel. */
export const MESES_RECUPERADO = 3;

export const nomeGerencia = (g: string) => (g === NAO_CADASTRADA ? 'Não cadastradas' : g.charAt(0) + g.slice(1).toLowerCase());
export const rotuloSupervisao = (s: string) => SUPERVISOES_COM_ABA.find((x) => x[1] === s)?.[2] ?? s;

// ---------------------------------------------------------------- nomes
/**
 * O SIG troca letras acentuadas pelo caractere de substituição (U+FFFD); casa esses nomes com a planilha de equipes
 * trocando cada um por "1 ou 2 caracteres quaisquer" (mesma regra dos artefatos).
 */
const RC = String.fromCharCode(65533);
export function chaveEquipe(nome: string, equipe: Record<string, unknown>): string | null {
  if (equipe[nome]) return nome;
  if (!nome || !nome.includes(RC)) return null;
  const re = new RegExp('^' + nome.split(RC).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.{1,2}') + '$');
  return Object.keys(equipe).find((k) => re.test(k)) ?? null;
}

// ---------------------------------------------------------------- metas
export interface ValorMeta {
  S: number;
  P: number;
}
export interface Metas {
  /** Meta própria da gerência (não é a soma das supervisões). */
  gerencia: Record<string, ValorMeta>;
  /** Chave 'gerência|supervisão'. */
  supervisao: Record<string, ValorMeta>;
  vendedora: Record<string, ValorMeta>;
  markup: ValorMeta;
}
export interface MembroEquipe {
  n: string;
  s: string;
  g: string;
}
export interface ResultadoMeta {
  m: number;
  mS: number;
  mP: number;
}

/**
 * Meta de um recorte (conjunto de vendedoras), regra única do Painel e da Parcial: se o recorte tem a gerência
 * inteira, vale a meta da gerência; senão, cada supervisão inteira no recorte usa a meta da supervisão; as vendedoras
 * restantes usam a meta individual. "Inteira" = todas as vendedoras do universo (com venda no mês ou com meta).
 * null quando nada do recorte tem meta.
 */
export function metaDoRecorte(nomes: Iterable<string>, universo: MembroEquipe[], metas: Metas, K: Recorte): ResultadoMeta | null {
  const set = new Set(nomes);
  const usados = new Set<string>();
  let m = 0,
    mS = 0,
    mP = 0,
    n = 0;
  const soma = (x: ValorMeta) => {
    m += K === 'T' ? x.S + x.P : x[K];
    mS += x.S;
    mP += x.P;
    n++;
  };
  const inteiro = (filtro: (v: MembroEquipe) => boolean) => {
    const todos = [...new Set(universo.filter(filtro).map((v) => v.n))];
    return todos.length && todos.every((z) => set.has(z) && !usados.has(z)) ? todos : null;
  };
  // Gerências antes das supervisões: a meta da gerência cobre as supervisões dela.
  for (const [g, x] of Object.entries(metas.gerencia)) {
    const todos = inteiro((v) => v.g === g);
    if (!todos) continue;
    soma(x);
    todos.forEach((z) => usados.add(z));
  }
  for (const [k, x] of Object.entries(metas.supervisao)) {
    const [g, s] = k.split('|');
    const todos = inteiro((v) => v.g === g && v.s === s);
    if (!todos) continue;
    soma(x);
    todos.forEach((z) => usados.add(z));
  }
  for (const nm of set) {
    const x = metas.vendedora[nm];
    if (!x || usados.has(nm)) continue;
    soma(x);
  }
  return n ? { m, mS, mP } : null;
}

// ---------------------------------------------------------------- dias úteis
export interface DiasUteis {
  /** Dias úteis do mês. */
  tot: number;
  /** Dias úteis até a data da última nota (Painel: projeção). */
  pas: number;
  /** Dias úteis antes de hoje (Parcial: hoje conta como restante). */
  antesDeHoje: number;
}
export const projecao = (v: number, du: DiasUteis) => (du.pas ? (v / du.pas) * du.tot : null);
/** Dias úteis que faltam no mês, contando hoje (0 quando o mês já acabou). */
export const diasRestantes = (du: DiasUteis) => Math.max(0, du.tot - du.antesDeHoje);
/** Quanto falta para bater a meta (0 quando já bateu). */
export const falta = (meta: number, feito: number) => Math.max(0, meta - feito);
/**
 * Meta do dia reajustada (16/12/2026): o que falta para a meta do mês dividido pelos dias úteis que restam, contando
 * hoje. Muda todo dia conforme o progresso: quem vende acima da meta do dia baixa a de amanhã, e vice-versa.
 * null sem meta ou com o mês encerrado.
 */
export const metaDia = (meta: number | null | undefined, feito: number, du: DiasUteis) => {
  const r = diasRestantes(du);
  return meta == null || !r ? null : falta(meta, feito) / r;
};

// ---------------------------------------------------------------- clientes
/** Situação do cliente com a vendedora numa categoria: 0 sem compra, 1 novo, 2 recuperado, 3 frequente. */
export type Situacao = 0 | 1 | 2 | 3;

/**
 * Classificação (regra do artefato, com a janela andando com o mês): atendido = venda líquida positiva no mês;
 * novo = sem nenhuma compra (com qualquer vendedora) antes do mês, no histórico guardado; recuperado = já comprou,
 * mas não nos MESES_RECUPERADO meses anteriores; os demais atendidos são frequentes. Em Papel e Padrão a mesma regra
 * olha só as compras daquela categoria.
 */
export function situacao(vendaNoMes: number, ultimoMesAntes: string | null, mes: string): Situacao {
  if (vendaNoMes <= 0) return 0;
  if (!ultimoMesAntes) return 1;
  return ultimoMesAntes < somarMeses(mes, -MESES_RECUPERADO) ? 2 : 3;
}

export function somarMeses(mes: string, n: number) {
  const [a, m] = mes.split('-').map(Number);
  const t = a * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const nomeMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;

// ---------------------------------------------------------------- formatação e termômetro
const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtN = (x: number) => nf0.format(x);
export const fmtR = (x: number) => 'R$ ' + nf0.format(x);
export const fmtR2 = (x: number) => 'R$ ' + nf2.format(x);
export const fmtN2 = (x: number) => nf2.format(x);
export const fmtP = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? '—' : nf1.format(x * 100) + '%');
export const dataBR = (iso: string) => iso.split('-').reverse().join('/');

/**
 * Cor do termômetro de atingimento: vermelho em 0%, laranja, amarelo e verde em 100% ou mais (escala dos artefatos,
 * com os tons do semáforo do DESIGN.md nas pontas). O número aparece sempre junto (a cor nunca é a única informação).
 */
const PARADAS: [number, number[]][] = [
  [0, [180, 35, 24]],
  [0.25, [196, 98, 16]],
  [0.5, [154, 98, 0]],
  [0.75, [120, 140, 30]],
  [1, [63, 122, 18]],
];
export function corAtingimento(p: number) {
  const q = Math.max(0, Math.min(1, p));
  for (let i = 1; i < PARADAS.length; i++) {
    if (q <= PARADAS[i][0]) {
      const [p0, c0] = PARADAS[i - 1];
      const [p1, c1] = PARADAS[i];
      const t = (q - p0) / (p1 - p0);
      return `rgb(${c0.map((x, j) => Math.round(x + (c1[j] - x) * t)).join(',')})`;
    }
  }
  return 'rgb(63,122,18)';
}
