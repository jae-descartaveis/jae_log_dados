/**
 * Ciclo de cada NF devolvida: todas as tentativas, em ordem de data (REGRAS §8, item 18).
 * Sem atualização manual: o andamento sai só da comparação dos dados (a NF reaparecendo).
 *
 * Situação da NF:
 *  - "cancelada"    -> alguma tentativa terminou em CANCELAR;
 *  - "entregue"     -> saiu de novo (romaneio do Fusion) depois da última devolução e não voltou;
 *  - "em andamento" -> todo o resto (reentrega sem confirmação de entrega ainda).
 */
import { diaDeOperacao } from '@/lib/monitoramento/regras/calendario';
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
  /**
   * Malha fina das notas inexplicáveis (item 74): reentrega que não reapareceu em nenhum romaneio
   * por mais de DIAS_MALHA_FINA dias corridos depois da última devolução. Conta como cancelada.
   */
  malhaFina?: boolean;
  /** Entregue com asterisco (regra 53): `entrega` é a saída de OUTRA NF do mesmo cliente. */
  presumida?: boolean;
  /** Cancelada por refaturamento (regra 56): NF nova do mesmo cliente com o mesmo valor. */
  refaturada?: SaidaNF;
}

/** Malha fina: dias corridos sem reaparecer até a NF em reentrega contar como cancelada (decisão de 19/11/2026: de 60 para 30 dias, porque reentrega parada há mais de 15 dias provavelmente já foi cancelada). */
export const DIAS_MALHA_FINA = 30;
const somarDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Dias de operação (seg a sex, sem feriado) entre duas datas, sem contar o dia inicial. */
export function diasOperacao(de: string, ate: string): number {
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
 * docs/monitoramento/RELATORIOS_PDF.md, Parte B.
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
  /** Código do cliente no Fusion ("Código ERP"). */
  cliente?: string;
  /** Valor do pedido no romaneio. */
  valor?: number;
  /**
   * Preenchido quando esta saída é de OUTRA NF do mesmo cliente, candidata a ter levado a reentrega
   * parada de `paraNF` (entrega presumida, regra 53).
   */
  paraNF?: string;
  /** A outra NF voltou naquele dia (está na base de devoluções): não serve como entrega presumida. */
  voltou?: boolean;
}

/**
 * Entrega presumida (regra 53, decisão de 23/11/2026): reentrega parada cujo MESMO cliente (código do
 * Fusion) recebeu outra entrega até 7 dias corridos depois da última tentativa conta como entregue, com
 * asterisco: hipótese de acordo com o cliente e pedido realocado no novo.
 */
export const DIAS_ENTREGA_PRESUMIDA = 7;
/**
 * A entrega presumida é EXCEÇÃO para reentrega demorada: só vale quando a própria NF está sem nova saída
 * há mais de DIAS_REENTREGA_DEMORADA dias corridos. O caminho principal continua sendo a NF nos romaneios.
 */
export const DIAS_REENTREGA_DEMORADA = 5;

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
 * Monta o ciclo de todas as NFs (regras de docs/monitoramento/RELATORIOS_PDF.md, B6):
 *  - alguma tentativa com CANCELAR                                   -> cancelada;
 *  - saiu de novo DEPOIS da última devolução e não voltou naquele dia -> entregue (dia e rota da saída);
 *  - ainda não saiu de novo, ou a base de devoluções do dia da saída não chegou -> em andamento.
 * Devolução e saída casam pela NF e pela mesma data (a base de devoluções registra o dia da saída).
 */
export function ciclosNF(todas: Devolucao[], hoje: string, opcoes: OpcoesCiclo = {}): Map<string, CicloNF> {
  const porNF = new Map<string, Devolucao[]>();
  for (const d of todas) porNF.set(d.nf, [...(porNF.get(d.nf) ?? []), d]);
  const saidasPorNF = new Map<string, SaidaNF[]>();
  const doCliente = new Map<string, SaidaNF[]>();
  for (const x of opcoes.saidas ?? []) {
    if (x.paraNF) doCliente.set(x.paraNF, [...(doCliente.get(x.paraNF) ?? []), x]);
    else saidasPorNF.set(x.nf, [...(saidasPorNF.get(x.nf) ?? []), x]);
  }
  const limite = opcoes.ultimaDataDevolucoes ?? '';

  const r = new Map<string, CicloNF>();
  for (const [nf, l] of porNF) {
    const tentativas = [...l].sort((a, b) => a.data.localeCompare(b.data));
    const ultimaDev = tentativas[tentativas.length - 1].data;
    const cancel = tentativas.find((t) => t.tratativa === 'CANCELAR');
    const saidas = [...(saidasPorNF.get(nf) ?? [])].sort((a, b) => a.data.localeCompare(b.data));
    const depois = saidas.filter((x) => x.data > ultimaDev);
    // Entregue: a primeira saída depois da última devolução, num dia cuja base de devoluções já chegou.
    const entregaDaNF = cancel ? undefined : depois.find((x) => limite && x.data <= limite);
    // Entrega presumida (regra 53): a NF não saiu mais, mas o mesmo cliente recebeu outra NF que não voltou,
    // até 7 dias corridos depois da última tentativa (num dia cuja base de devoluções já chegou).
    // Exceções (regras 53 e 56): só para reentrega demorada (> 5 dias sem nova saída da própria NF).
    const excecao = !cancel && !entregaDaNF && !depois.length && hoje > somarDias(ultimaDev, DIAS_REENTREGA_DEMORADA);
    const janela = (doCliente.get(nf) ?? [])
      .filter((x) => x.nf !== nf && x.data > ultimaDev && x.data <= somarDias(ultimaDev, DIAS_ENTREGA_PRESUMIDA))
      .sort((a, b) => a.data.localeCompare(b.data));
    // Refaturada (regra 56, revisada em 23/11/2026): o mesmo cliente recebeu uma NF de OUTRO NÚMERO em até 7 dias.
    // Entregue só vale quando a PRÓPRIA NF sai de novo; NF nova (mesmo valor ou não) é outra linha, e a antiga
    // conta como CANCELADA (refaturada). A de mesmo valor tem preferência como "a que substituiu".
    const valorNF = saidas.find((x) => x.valor !== undefined)?.valor ?? tentativas[tentativas.length - 1].valor;
    const refaturada = excecao
      ? (valorNF ? janela.find((x) => x.valor !== undefined && Math.abs(x.valor - valorNF) < 0.01) : undefined) ?? janela[0]
      : undefined;
    // Entrega presumida (Entregue*, antiga regra 53): DESATIVADA em 23/11/2026 (NF de outro número não é entrega).
    const presumida: SaidaNF | undefined = undefined;
    const entrega = entregaDaNF ?? presumida;
    // Malha fina: sem cancelamento, sem entrega e sem NENHUMA saída depois da última devolução por mais de DIAS_MALHA_FINA dias corridos.
    const prazo = somarDias(ultimaDev, DIAS_MALHA_FINA);
    const malhaFina = !cancel && !refaturada && !entrega && !depois.length && hoje > prazo;
    const situacao: SituacaoNF = cancel || refaturada || malhaFina ? 'cancelada' : entrega ? 'entregue' : 'em_andamento';
    const fim = cancel ? cancel.data : refaturada ? refaturada.data : entrega ? entrega.data : malhaFina ? prazo : hoje;
    r.set(nf, {
      nf,
      cliente: tentativas[tentativas.length - 1].cliente,
      tentativas,
      situacao,
      diasEmAberto: diasOperacao(tentativas[0].data, fim),
      saidas,
      entrega,
      emRota: !cancel && !refaturada && !entrega ? depois[depois.length - 1] : undefined,
      malhaFina: malhaFina || undefined,
      presumida: presumida ? true : undefined,
      refaturada,
    });
  }
  return r;
}

/**
 * Indicadores de reentrega (item 75), sobre as NFs que foram para reentrega:
 *  - diasAteEntrega: média de dias de operação da 1ª ocorrência até a entrega realizada (só entregues);
 *  - diasEntreTentativas: média de dias de operação entre uma tentativa e a seguinte, com ou sem
 *    sucesso (tentativas = cada devolução + a saída em que foi entregue);
 *  - naPrimeira: entregues já na 1ª reentrega (uma devolução só, depois entregue), sobre as entregues;
 *  - tentativasPorEntregue: média de tentativas até entregar (devoluções + a entrega).
 */
export function indicadoresReentrega(ciclos: CicloNF[]) {
  const entregues = ciclos.filter((c) => c.situacao === 'entregue' && c.entrega);
  const intervalos: number[] = [];
  for (const c of ciclos) {
    const datas = [...c.tentativas.map((t) => t.data), ...(c.entrega ? [c.entrega.data] : [])];
    for (let i = 1; i < datas.length; i++) intervalos.push(diasOperacao(datas[i - 1], datas[i]));
  }
  const media = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
  return {
    entregues: entregues.length,
    diasAteEntrega: media(entregues.map((c) => diasOperacao(c.tentativas[0].data, c.entrega!.data))),
    intervalos: intervalos.length,
    diasEntreTentativas: media(intervalos),
    naPrimeira: entregues.length ? entregues.filter((c) => c.tentativas.length === 1).length / entregues.length : null,
    tentativasPorEntregue: media(entregues.map((c) => c.tentativas.length + 1)),
  };
}

/** Último dia com a base de devoluções no banco (a partir das contagens leves de `datas`). */
export const ultimaDataComDevolucoes = (datas: { data: string; devolucoes: number }[]) =>
  [...datas].reverse().find((x) => x.devolucoes > 0)?.data ?? '';

export const ROTULO_SITUACAO: Record<SituacaoNF, string> = {
  entregue: 'Entregue',
  em_andamento: 'Em andamento',
  cancelada: 'Cancelada',
};
