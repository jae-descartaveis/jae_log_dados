import type { Agendamento, Canal, EstadoAgendamento, EstadoCarga, Nota, Solicitante } from './tipos';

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

export const NOME_SOLICITANTE: Record<Solicitante, string> = { fornecedor: 'Fornecedor', jae: 'JAE' };
export const NOME_CANAL: Record<Canal, string> = { whatsapp: 'WhatsApp', email: 'E-mail', telefone: 'Telefone' };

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
    valor: notas.reduce((s, n) => s + (n.nfValor ?? 0), 0),
    temValor: notas.some((n) => n.nfValor !== null),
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
  valor: number;
}

/** Totais de uma lista de agendamentos (faixa de indicadores e relatório diário). Cancelados não entram. */
export function resumir(lista: Agendamento[]): ResumoDia {
  const validos = lista.filter((a) => a.estado !== 'cancelado');
  const notas = (f: (a: Agendamento) => boolean) => validos.filter(f).reduce((s, a) => s + a.notas.length, 0);
  const t = totaisNotas(validos.flatMap((a) => a.notas));
  return {
    notas: notas(() => true),
    carros: validos.length,
    notasRecebidas: notas((a) => a.estado === 'recebido'),
    notasAguardando: notas((a) => a.estado === 'agendado'),
    volumes: t.volumes,
    pesoKg: t.pesoKg,
    valor: t.valor,
  };
}

/** Texto único para a busca: senha, fornecedor, OCs, NFs, produtos, comprador, local, placa. */
export function textoBusca(a: Agendamento): string {
  return [a.senha, a.fornecedor, ...a.notas.flatMap((n) => [n.ordemCompra, n.nfNumero ?? '', n.tipoProduto]), a.comprador, a.local, a.recebimento?.placa ?? '']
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
