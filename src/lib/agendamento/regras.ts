import type { Agendamento, EstadoAgendamento, EstadoCarga, JanelaRecebimento, Nota, Recebimento } from './tipos';

export const NOME_ESTADO: Record<EstadoAgendamento, string> = {
  agendado: 'Agendado',
  recebido: 'Recebido',
  cancelado: 'Cancelado',
};

/** Agendado, data já passou e ainda sem baixa: aguarda baixa (se foi ontem) ou precisa ser reagendado. */
export const semBaixa = (a: Agendamento, hoje: string) => a.estado === 'agendado' && a.dataAgenda < hoje;

/** Situação exibida: a gravada, ou "Sem baixa" quando o dia já passou sem recebimento. */
export function situacaoExibida(a: Agendamento, hoje: string): { texto: string; tom: 'neutro' | 'verde' | 'amarelo' | 'vermelho' } {
  if (semBaixa(a, hoje)) return { texto: 'Sem baixa', tom: 'amarelo' };
  return { texto: NOME_ESTADO[a.estado], tom: TOM_ESTADO[a.estado] };
}

export const NOME_CARGA: Record<EstadoCarga, string> = {
  aguardando: 'Aguardando',
  em_descarga: 'Em descarga',
  recebida: 'Recebida',
};


/** Tom de cor (DESIGN.md §2.4) de cada situação; sempre acompanhado do texto. */
export const TOM_ESTADO: Record<EstadoAgendamento, 'neutro' | 'verde' | 'amarelo' | 'vermelho'> = {
  agendado: 'neutro',
  recebido: 'verde',
  cancelado: 'vermelho',
};

/** Senha de 5 dígitos que não se repete entre os agendamentos existentes. */
export function novaSenha(existentes: Iterable<string>): string {
  const usadas = new Set(existentes);
  for (;;) {
    const s = String(10000 + Math.floor(Math.random() * 90000));
    if (!usadas.has(s)) return s;
  }
}

/** Uma linha por nota (Agenda e Agendamento diário): a contagem oficial é de LINHAS = notas. */
export interface LinhaNota {
  a: Agendamento;
  nota: Nota;
  /** Posição da nota no agendamento (0 = primeira). */
  i: number;
}
export const linhasDeNotas = (lista: Agendamento[]): LinhaNota[] => lista.flatMap((a) => a.notas.map((nota, i) => ({ a, nota, i })));

/** Totais das notas de um agendamento. */
export function totaisNotas(notas: Nota[]) {
  return {
    volumes: notas.reduce((s, n) => s + n.quantidade, 0),
    pesoKg: notas.reduce((s, n) => s + n.pesoKg, 0),
  };
}

export interface ResumoDia {
  /** Notas agendadas (linhas). */
  notas: number;
  /** Agendamentos (carros) com essas notas. */
  carros: number;
  notasRecebidas: number;
  notasAguardando: number;
  volumes: number;
  pesoKg: number;
  /** Média do tempo de descarga dos recebimentos com início e fim lançados (min); null sem nenhum. */
  descargaMediaMin: number | null;
}

/**
 * Entra nos indicadores? Os marcados "fora dos indicadores" (importados do sistema antigo sem baixa lançada,
 * considerados recebidos) nunca entram. Todo indicador novo do Agendamento deve filtrar por aqui.
 */
export const entraNosIndicadores = (a: Agendamento) => !a.foraIndicadores;

/** Totais de uma lista de agendamentos (faixa de indicadores e relatório diário). Cancelados não entram. */
export function resumir(lista: Agendamento[]): ResumoDia {
  const validos = lista.filter((a) => a.estado !== 'cancelado' && entraNosIndicadores(a));
  const notas = (f: (a: Agendamento) => boolean) => validos.filter(f).reduce((s, a) => s + a.notas.length, 0);
  const t = totaisNotas(validos.flatMap((a) => a.notas));
  return {
    notas: notas(() => true),
    carros: validos.length,
    notasRecebidas: notas((a) => a.estado === 'recebido'),
    notasAguardando: notas((a) => a.estado === 'agendado'),
    volumes: t.volumes,
    pesoKg: t.pesoKg,
    descargaMediaMin: (() => {
      const ds = validos.map((a) => (a.recebimento ? calculoRecebimento(a.recebimento, a.previsaoMin).descarga : null)).filter((x): x is number => x !== null);
      return ds.length ? Math.round(ds.reduce((s, x) => s + x, 0) / ds.length) : null;
    })(),
  };
}

/** Texto único para a busca: senha, fornecedor, OCs, NFs, produtos, comprador, local. */
export function textoBusca(a: Agendamento): string {
  return [a.senha, a.fornecedor, ...a.notas.flatMap((n) => [n.ordemCompra, n.nfNumero ?? '', n.tipoProduto]), a.comprador, a.local]
    .join(' ')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

// ---------- Formatação ----------

export const fmtNum = (n: number, casas = 0) => n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
export const fmtMoeda = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** AAAA-MM-DD → DD/MM/AAAA */
export const fmtData = (iso: string) => {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
};

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
export const diaSemana = (iso: string) => DIAS[new Date(`${iso}T12:00:00`).getDay()];

/** Soma dias a uma data AAAA-MM-DD. */
export function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Hoje em São Paulo, AAAA-MM-DD. */
export const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

// ---------- Limite de tempo do dia (pedido de 25/11/2026) ----------

const emMin = (h: string) => {
  const [a, b] = h.split(':').map(Number);
  return (a || 0) * 60 + (b || 0);
};

/**
 * Capacidade de recebimento do dia, em minutos de box: (horário final − inicial − almoço) × boxes.
 * Ex.: 07:00–15:00 com 60 min de almoço e 3 boxes = 420 × 3 = 1.260 min.
 */
export const limiteDiaMin = (j: JanelaRecebimento) => Math.max(0, emMin(j.horarioFinal) - emMin(j.horarioInicial) - j.almocoMin) * j.boxes;

/** Tempo que um agendamento ocupa: a previsão informada (ou o tempo padrão por box) + a margem de segurança. */
export const consumoMin = (a: Pick<Agendamento, 'previsaoMin'>, j: JanelaRecebimento) => (a.previsaoMin ?? j.tempoPorBoxMin) + j.margemSegurancaMin;

export interface OcupacaoDia {
  limite: number;
  total: number;
  /** Agendamentos que entraram depois de o limite já estar estourado (ou que o estouraram), por id. */
  acima: Set<number>;
  /** Total acumulado do dia logo depois de cada agendamento, por id. */
  acumulado: Map<number, number>;
}

/**
 * Soma, na ordem em que os agendamentos foram criados (id), o tempo previsto de recebimento do dia.
 * O agendamento que faz a soma passar do limite e todos os criados depois dele ficam marcados como "acima do limite".
 * Cancelados não entram.
 */
export function ocupacaoDia(lista: Agendamento[], data: string, j: JanelaRecebimento): OcupacaoDia {
  const limite = limiteDiaMin(j);
  const doDia = lista.filter((a) => a.dataAgenda === data && a.estado !== 'cancelado').sort((x, y) => x.id - y.id);
  const acima = new Set<number>();
  const acumulado = new Map<number, number>();
  let total = 0;
  for (const a of doDia) {
    total += consumoMin(a, j);
    acumulado.set(a.id, total);
    if (total > limite) acima.add(a.id);
  }
  return { limite, total, acima, acumulado };
}

/** "8h20" a partir de minutos. */
export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m} min`);

// ---------- Cálculo do recebimento (pedido de 25/11/2026) ----------

/** Minutos entre dois horários HH:MM do mesmo dia; null se faltar algum ou se o fim for antes do início. */
export function minutosEntre(de: string, ate: string): number | null {
  if (!de || !ate) return null;
  const d = emMin(ate) - emMin(de);
  return d >= 0 ? d : null;
}

export interface CalculoRecebimento {
  /** Da entrada da NF-e ao início da descarga (espera no pátio). */
  espera: number | null;
  /** Do início ao fim da descarga. */
  descarga: number | null;
  /** Da entrada ao fim da descarga. */
  total: number | null;
  /** Descarga − previsão do agendamento (positivo = passou da previsão). */
  diferencaPrevisao: number | null;
}

export function calculoRecebimento(r: Pick<Recebimento, 'horaEntrada' | 'horaInicioDescarga' | 'horaFimDescarga'>, previsaoMin: number | null): CalculoRecebimento {
  const descarga = minutosEntre(r.horaInicioDescarga, r.horaFimDescarga);
  return {
    espera: minutosEntre(r.horaEntrada, r.horaInicioDescarga),
    descarga,
    total: minutosEntre(r.horaEntrada, r.horaFimDescarga),
    diferencaPrevisao: descarga !== null && previsaoMin ? descarga - previsaoMin : null,
  };
}
