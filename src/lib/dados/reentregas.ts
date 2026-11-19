/**
 * Ciclo de cada NF devolvida: todas as tentativas, em ordem de data (REGRAS §8, item 18).
 * Sem atualização manual: o andamento sai só da comparação dos dados (a NF reaparecendo).
 *
 * Situação da NF:
 *  - "cancelada"    -> alguma tentativa terminou em CANCELAR;
 *  - "entregue"     -> saiu de novo (romaneio do Fusion) depois da última devolução e não voltou;
 *  - "em andamento" -> todo o resto (reentrega sem confirmação de entrega ainda).
 */
import { diaDeOperacao } from '@/lib/regras/calendario';
import type { Devolucao } from './tipos';

export type SituacaoNF = 'entregue' | 'em_andamento' | 'cancelada';

export interface CicloNF {
  nf: string;
  cliente: string;
  tentativas: Devolucao[]; // em ordem de data
  situacao: SituacaoNF;
  /** Dias de operação desde a primeira devolução até hoje (ou até o cancelamento / a entrega). */
  diasEmAberto: number;
  /** Todas as saídas da NF em romaneios do Fusion (inclusive as que voltaram). */
  saidas: SaidaNF[];
  /** Saída em que a NF foi entregue (saiu depois da última devolução e não voltou). */
  entrega?: SaidaNF;
  /** Saiu de novo, mas a base de devoluções daquele dia ainda não chegou. */
  emRota?: SaidaNF;
}

/** Dias de operação (seg a sex, sem feriado) entre duas datas, sem contar o dia inicial. */
function diasOperacao(de: string, ate: string): number {
  let n = 0;
  const d = new Date(`${de}T00:00:00Z`);
  const fim = new Date(`${ate}T00:00:00Z`);
  while (d < fim) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (diaDeOperacao(d.toISOString().slice(0, 10))) n++;
  }
  return n;
}

/**
 * Saída da NF para entrega: a NF aparece no romaneio de uma operação (tabela `pedidos`, Fusion DMS).
 * docs/RELATORIOS_PDF.md, Parte B.
 */
export interface SaidaNF {
  nf: string;
  data: string;
  idCarga: string;
  rota: string;
  /** Equipe da operação do romaneio (vazio se a operação ainda não estiver no banco). */
  veiculo?: string;
  motorista?: string;
  ajudantes?: string;
}

export interface OpcoesCiclo {
  /** Saídas (romaneios do Fusion) das NFs. Sem elas, nenhuma NF é dada como entregue. */
  saidas?: SaidaNF[];
  /**
   * Último dia com a base de devoluções no banco. Uma saída posterior ainda não pode ser
   * dada como entregue: a devolução daquele dia pode não ter chegado.
   */
  ultimaDataDevolucoes?: string;
}

/**
 * Monta o ciclo de todas as NFs (regras de docs/RELATORIOS_PDF.md, B6):
 *  - alguma tentativa com CANCELAR                                   -> cancelada;
 *  - saiu de novo DEPOIS da última devolução e não voltou naquele dia -> entregue (dia e rota da saída);
 *  - ainda não saiu de novo, ou a base de devoluções do dia da saída não chegou -> em andamento.
 * Devolução e saída casam pela NF e pela mesma data (a base de devoluções registra o dia da saída).
 */
export function ciclosNF(todas: Devolucao[], hoje: string, opcoes: OpcoesCiclo = {}): Map<string, CicloNF> {
  const porNF = new Map<string, Devolucao[]>();
  for (const d of todas) porNF.set(d.nf, [...(porNF.get(d.nf) ?? []), d]);
  const saidasPorNF = new Map<string, SaidaNF[]>();
  for (const x of opcoes.saidas ?? []) saidasPorNF.set(x.nf, [...(saidasPorNF.get(x.nf) ?? []), x]);
  const limite = opcoes.ultimaDataDevolucoes ?? '';

  const r = new Map<string, CicloNF>();
  for (const [nf, l] of porNF) {
    const tentativas = [...l].sort((a, b) => a.data.localeCompare(b.data));
    const ultimaDev = tentativas[tentativas.length - 1].data;
    const cancel = tentativas.find((t) => t.tratativa === 'CANCELAR');
    const saidas = [...(saidasPorNF.get(nf) ?? [])].sort((a, b) => a.data.localeCompare(b.data));
    const depois = saidas.filter((x) => x.data > ultimaDev);
    // Entregue: a primeira saída depois da última devolução, num dia cuja base de devoluções já chegou.
    const entrega = cancel ? undefined : depois.find((x) => limite && x.data <= limite);
    const situacao: SituacaoNF = cancel ? 'cancelada' : entrega ? 'entregue' : 'em_andamento';
    const fim = cancel ? cancel.data : entrega ? entrega.data : hoje;
    r.set(nf, {
      nf,
      cliente: tentativas[tentativas.length - 1].cliente,
      tentativas,
      situacao,
      diasEmAberto: diasOperacao(tentativas[0].data, fim),
      saidas,
      entrega,
      emRota: !cancel && !entrega ? depois[depois.length - 1] : undefined,
    });
  }
  return r;
}

/** Último dia com a base de devoluções no banco (a partir das contagens leves de `datas`). */
export const ultimaDataComDevolucoes = (datas: { data: string; devolucoes: number }[]) =>
  [...datas].reverse().find((x) => x.devolucoes > 0)?.data ?? '';

export const ROTULO_SITUACAO: Record<SituacaoNF, string> = {
  entregue: 'Entregue',
  em_andamento: 'Em andamento',
  cancelada: 'Cancelada',
};
