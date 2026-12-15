/**
 * Pedido de venda do Estoque (15/12/2026): a listagem de pedidos em separação do WMS (Separação / Pedido Venda /
 * Listagem do Nexus) com o andamento e a marca de papelaria. Tipos e contas que valem no navegador e no servidor; a
 * leitura do WMS e do banco fica em pedidosVendaBanco.ts.
 *
 * O WMS não manda a situação do pedido (o campo status vem vazio). A situação sai dos itens: um item está separado
 * quando tem o usuário da separação.
 */

/** Item do pedido como guardado na cópia do WMS. */
export interface ItemPv {
  item: string;
  sku: string;
  descricao: string;
  qtde: number;
  valor: number;
  /** Usuário do WMS que separou; null = ainda não separado. */
  separadoPor: string | null;
  /** "AAAA-MM-DD HH:MM" (horário de São Paulo, como vem do WMS); null = ainda não separado. */
  separadoEm: string | null;
}

/** Pedido como guardado na cópia do WMS. */
export interface PedidoPv {
  pedido: string;
  carga: string;
  codCliente: string;
  cliente: string;
  transportadora: string;
  /** AAAA-MM-DD */
  emissao: string;
  itens: ItemPv[];
}

export type SituacaoPv = 'nao_iniciado' | 'em_separacao' | 'separado';
export type PapelariaPv = 'so' | 'contem' | 'sem';

export const NOME_SITUACAO: Record<SituacaoPv, string> = { nao_iniciado: 'Não iniciado', em_separacao: 'Em separação', separado: 'Separado' };
export const NOME_PAPELARIA: Record<PapelariaPv, string> = { so: 'Só papelaria', contem: 'Contém papelaria', sem: 'Sem papelaria' };

export interface ItemTela extends ItemPv {
  /** Grupo do produto no SIG (última coleta do Compras); null = produto fora do cadastro coletado. */
  grupo: number | null;
  papelaria: boolean;
}

/** Pedido pronto para a tela: situação, andamento e papelaria já calculados. */
export interface PedidoTela extends Omit<PedidoPv, 'itens'> {
  itens: ItemTela[];
  situacao: SituacaoPv;
  separados: number;
  total: number;
  /** Itens separados ÷ itens do pedido, de 0 a 100. */
  andamento: number;
  papelaria: PapelariaPv;
  itensPapelaria: number;
  /** Última separação de um item do pedido ("AAAA-MM-DD HH:MM"). */
  ultimaSeparacao: string | null;
}

export interface RespostaPedidos {
  dia: string;
  /** Quando a cópia foi lida do WMS (ISO); null = nunca lida. */
  lidoEm: string | null;
  /** Versão do conteúdo (quando os pedidos mudaram + grupos de papelaria); a tela devolve para não baixar de novo. */
  versao: string;
  /** true = nada mudou desde a versão que a tela mandou: pedidos vem vazio e a tela mantém a lista que tem. */
  semMudanca: boolean;
  pedidos: PedidoTela[];
  gruposPapelaria: number[];
  /** Aviso quando o WMS não respondeu e a tela mostra a última cópia. */
  aviso: string;
}

/** Monta o pedido da tela a partir da cópia do WMS e dos grupos do SIG. */
export function paraTela(p: PedidoPv, grupoDe: Map<string, number>, gruposPapelaria: Set<number>): PedidoTela {
  const itens: ItemTela[] = p.itens.map((i) => {
    const grupo = grupoDe.get(i.sku) ?? null;
    return { ...i, grupo, papelaria: grupo !== null && gruposPapelaria.has(grupo) };
  });
  const total = itens.length;
  const separados = itens.filter((i) => i.separadoPor).length;
  const itensPapelaria = itens.filter((i) => i.papelaria).length;
  const ultimaSeparacao = itens.reduce<string | null>((u, i) => (i.separadoEm && (!u || i.separadoEm > u) ? i.separadoEm : u), null);
  return {
    ...p,
    itens,
    total,
    separados,
    andamento: total ? Math.round((separados / total) * 1000) / 10 : 0,
    situacao: !separados ? 'nao_iniciado' : separados < total ? 'em_separacao' : 'separado',
    itensPapelaria,
    papelaria: itensPapelaria && itensPapelaria === total ? 'so' : itensPapelaria ? 'contem' : 'sem',
    ultimaSeparacao,
  };
}

/** Indicadores do topo da tela, sobre a lista mostrada. */
export function indicadores(pedidos: PedidoTela[], lidoEm: string | null) {
  const conta = (f: (p: PedidoTela) => boolean) => pedidos.filter(f).length;
  const itens = pedidos.reduce((s, p) => s + p.total, 0);
  const separados = pedidos.reduce((s, p) => s + p.separados, 0);
  // Ritmo e separadores ativos: separações dos últimos 30 e 60 minutos antes da leitura (horário de São Paulo).
  const ref = lidoEm ? horaSP(lidoEm) : null;
  const desde = (min: number) => (ref ? menosMinutos(ref, min) : null);
  const d30 = desde(30);
  const d60 = desde(60);
  const todos = pedidos.flatMap((p) => p.itens).filter((i) => i.separadoEm);
  return {
    pedidos: pedidos.length,
    naoIniciados: conta((p) => p.situacao === 'nao_iniciado'),
    emSeparacao: conta((p) => p.situacao === 'em_separacao'),
    separados: conta((p) => p.situacao === 'separado'),
    itens,
    itensSeparados: separados,
    andamento: itens ? Math.round((separados / itens) * 1000) / 10 : 0,
    separadoresAtivos: d30 ? new Set(todos.filter((i) => i.separadoEm! >= d30).map((i) => i.separadoPor)).size : 0,
    itensUltimaHora: d60 ? todos.filter((i) => i.separadoEm! >= d60).length : 0,
    soPapelaria: conta((p) => p.papelaria === 'so'),
    contemPapelaria: conta((p) => p.papelaria === 'contem'),
    semPapelaria: conta((p) => p.papelaria === 'sem'),
    comPapelaria: conta((p) => p.papelaria !== 'sem'),
    papelariaPendente: conta((p) => p.papelaria !== 'sem' && p.situacao !== 'separado'),
    papelariaFinalizados: conta((p) => p.papelaria !== 'sem' && p.situacao === 'separado'),
  };
}

/** Uma linha por conferente (quem separou no WMS, `user_separacao`). */
export interface Conferente {
  nome: string;
  /** Pedidos em que separou ao menos um item. */
  pedidos: number;
  /** Pedidos já separados por inteiro em que ele fez a última separação. */
  concluidos: number;
  itens: number;
  /** Itens de papelaria que separou. */
  itensPapelaria: number;
  itensUltimaHora: number;
  primeira: string;
  ultima: string;
  /** Itens por hora entre a primeira e a última separação (null com menos de 15 minutos de trabalho). */
  porHora: number | null;
  /** Separou nos últimos 30 minutos antes da leitura. */
  ativo: boolean;
}

/** Indicadores por conferente, do que mais separou para o que menos. */
export function porConferente(pedidos: PedidoTela[], lidoEm: string | null): Conferente[] {
  const ref = lidoEm ? horaSP(lidoEm) : null;
  const d30 = ref ? menosMinutos(ref, 30) : null;
  const d60 = ref ? menosMinutos(ref, 60) : null;
  const mapa = new Map<string, Conferente & { _pedidos: Set<string> }>();
  for (const p of pedidos) {
    for (const i of p.itens) {
      if (!i.separadoPor) continue;
      let c = mapa.get(i.separadoPor);
      if (!c) {
        c = { nome: i.separadoPor, pedidos: 0, concluidos: 0, itens: 0, itensPapelaria: 0, itensUltimaHora: 0, primeira: '', ultima: '', porHora: null, ativo: false, _pedidos: new Set() };
        mapa.set(i.separadoPor, c);
      }
      c._pedidos.add(p.pedido);
      c.itens += 1;
      if (i.papelaria) c.itensPapelaria += 1;
      if (i.separadoEm) {
        if (!c.primeira || i.separadoEm < c.primeira) c.primeira = i.separadoEm;
        if (!c.ultima || i.separadoEm > c.ultima) c.ultima = i.separadoEm;
        if (d60 && i.separadoEm >= d60) c.itensUltimaHora += 1;
        if (d30 && i.separadoEm >= d30) c.ativo = true;
      }
    }
    if (p.situacao === 'separado' && p.ultimaSeparacao) {
      const ultimo = p.itens.find((i) => i.separadoEm === p.ultimaSeparacao && i.separadoPor);
      const c = ultimo && mapa.get(ultimo.separadoPor!);
      if (c) c.concluidos += 1;
    }
  }
  return [...mapa.values()]
    .map(({ _pedidos, ...c }) => {
      const min = c.primeira && c.ultima ? minutosEntre(c.primeira, c.ultima) : 0;
      return { ...c, pedidos: _pedidos.size, porHora: min >= 15 ? Math.round((c.itens / min) * 600) / 10 : null };
    })
    .sort((a, b) => b.itens - a.itens || a.nome.localeCompare(b.nome));
}

function minutosEntre(a: string, b: string): number {
  const t = (x: string) => new Date(`${x.replace(' ', 'T')}:00Z`).getTime();
  return (t(b) - t(a)) / 60_000;
}

/** "AAAA-MM-DD HH:MM" em São Paulo de um instante ISO. */
export function horaSP(iso: string): string {
  const f = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return f.format(new Date(iso)).replace(',', '');
}

/** Tira minutos de "AAAA-MM-DD HH:MM" (sem fuso: a conta é só no relógio). */
function menosMinutos(t: string, min: number): string {
  const d = new Date(`${t.replace(' ', 'T')}:00Z`);
  d.setUTCMinutes(d.getUTCMinutes() - min);
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

/** "AAAA-MM-DD HH:MM" → "DD/MM HH:MM". */
export const fmtSeparacao = (t: string | null) => (t ? `${t.slice(8, 10)}/${t.slice(5, 7)} ${t.slice(11, 16)}` : '');
