import { INICIO_MOVIMENTACAO } from './regras';

export { INICIO_MOVIMENTACAO };

/**
 * Relatório de Movimentação de Compras (03/12/2026), no padrão do relatório do SIG: uma linha por NF recebida
 * que o fiscal conferiu, com os valores do XML da NF-e (ag_nfe). Começa em INICIO_MOVIMENTACAO (sem datas
 * anteriores, constante em regras.ts). Aqui ficam só tipos e contas (valem no navegador); a leitura do banco
 * fica em movimentacaoBanco.ts.
 */
export interface LinhaMovimentacao {
  chave: string;
  documento: string;
  emissao: string;
  fornecedor: string;
  uf: string;
  produtos: number;
  icms: number;
  icmsNaoApro: number;
  icmsSt: number;
  ipi: number;
  ipiNaoApro: number;
  frete: number;
  outras: number;
  descontos: number;
  total: number;
}

export type TotaisMovimentacao = Omit<LinhaMovimentacao, 'chave' | 'documento' | 'emissao' | 'fornecedor' | 'uf'>;

export const CAMPOS_VALOR: (keyof TotaisMovimentacao)[] = ['produtos', 'icms', 'icmsNaoApro', 'icmsSt', 'ipi', 'ipiNaoApro', 'frete', 'outras', 'descontos', 'total'];

export function totalizar(linhas: LinhaMovimentacao[]): TotaisMovimentacao {
  const t = Object.fromEntries(CAMPOS_VALOR.map((c) => [c, 0])) as TotaisMovimentacao;
  for (const l of linhas) for (const c of CAMPOS_VALOR) t[c] = Math.round((t[c] + l[c]) * 100) / 100;
  return t;
}

/** Situação da NF-e de uma nota para o relatório. */
export type SituacaoNfe = 'ok' | 'sem_nfe' | 'sem_xml' | 'cancelada';

export interface NotaMovimentacao {
  agendamentoId: number;
  nf: string;
  /** Fornecedor da agenda (quando a NF-e ainda não chegou) e se o Recebimento já marcou a carga (10/12/2026: a tela não depende mais da agenda carregada). */
  fornecedor: string;
  recebida: boolean;
  situacao: SituacaoNfe;
  linha: LinhaMovimentacao | null;
  /** Já está num relatório assinado do mesmo dia. */
  relatada: boolean;
}

/** Relatório gravado no histórico (ag_relatorios_movimentacao). */
export interface RelatorioMovimentacao {
  id: number;
  data_de: string;
  data_ate: string;
  gerado_em: string;
  usuario_nome: string;
  fiscal_nome: string;
  quantidade: number;
  valor_total: number;
  assinatura?: string;
  linhas?: LinhaMovimentacao[];
  totais?: TotaisMovimentacao;
}

/** Dia sem relatório assinado, até ontem (10/12/2026): aparece no histórico como "Aguardando relatório". */
export interface DiaAguardando {
  data: string;
  notas: number;
}

/**
 * Quem assina (e apaga) o Relatório de Movimentação (04/12/2026): administrador do Agendamento e
 * Operador + Fiscal (aba Usuários). Operador comum e leitor só veem.
 */
export const podeAssinarMovimentacao = (u: { papel: string; fiscalAgendamento: boolean }) => u.papel === 'admin' || u.fiscalAgendamento;
