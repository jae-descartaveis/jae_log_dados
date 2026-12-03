import type { Agendamento, CampoCadastro, EstadoAgendamento, EstadoCarga, JanelaRecebimento, Nota, Recebimento } from './tipos';

export const NOME_ESTADO: Record<EstadoAgendamento, string> = {
  agendado: 'Agendado',
  recebido: 'Recebido',
  nao_entregue: 'Não entregue',
  cancelado: 'Cancelado',
};

/** Agendado, data já passou e ainda sem baixa: aguarda baixa (se foi ontem) ou precisa ser reagendado. */
export const semBaixa = (a: Agendamento, hoje: string) => a.estado === 'agendado' && a.dataAgenda < hoje;

/** Baixa lançada pelo formulário (26/11/2026). Recebido sem ela = carga entregue, baixa ainda pendente. */
export const baixaLancada = (a: Agendamento) => Boolean(a.recebimento?.baixaEm);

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
  nao_entregue: 'vermelho',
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
  notasNaoEntregues: number;
  volumes: number;
  pesoKg: number;
  /** Média, por NF, do tempo de descarga (entrada para descarga → saída), entre as que têm os dois horários (min); null sem nenhuma. */
  descargaMediaMin: number | null;
  /** Média, por NF, do tempo total da operação (chegada → saída), entre as que têm os dois horários (min); null sem nenhuma. */
  operacaoMediaMin: number | null;
  /** Quantas NFs entraram na média da operação. */
  operacaoNfs: number;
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
  const ops = temposPorNF(validos).map((x) => x.calc.total).filter((x): x is number => x !== null);
  return {
    operacaoMediaMin: ops.length ? Math.round(ops.reduce((s, x) => s + x, 0) / ops.length) : null,
    operacaoNfs: ops.length,
    notas: notas(() => true),
    carros: validos.length,
    notasRecebidas: notas((a) => a.estado === 'recebido'),
    // Aguardando baixa: agendado ou recebido (marcado no dia) sem a baixa lançada ainda.
    notasAguardando: notas((a) => a.estado === 'agendado' || (a.estado === 'recebido' && !baixaLancada(a))),
    notasNaoEntregues: notas((a) => a.estado === 'nao_entregue'),
    volumes: t.volumes,
    pesoKg: t.pesoKg,
    descargaMediaMin: (() => {
      // Por NF (26/11/2026): cada NF conta uma vez.
      const ds = temposPorNF(validos).map((t) => t.calc.descarga).filter((x): x is number => x !== null);
      return ds.length ? Math.round(ds.reduce((s, x) => s + x, 0) / ds.length) : null;
    })(),
  };
}

/**
 * Cargas que eram do dia e foram para outro (27/11/2026: a Pontual Têxtil não veio em 26/11 e veio em 27/11;
 * o dia 26 tem que mostrar 21/22, com ela como reagendada). Id → nova data:
 *  - reagendamento registrado: o dia está no histórico `reagendamentos` e o agendamento hoje é de outra data;
 *  - pela NOTA, mesmo sem reagendamento registrado: agendamento do dia cancelado ou não entregue cuja NF
 *    aparece num agendamento de data posterior.
 */
export function reagendadosDoDia(lista: Agendamento[], dia: string): Map<number, string> {
  const r = new Map<number, string>();
  for (const a of lista) if (a.dataAgenda !== dia && a.estado !== 'cancelado' && a.reagendamentos.includes(dia)) r.set(a.id, a.dataAgenda);
  const nf = (s: string | null) => String(s ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  const depois = lista.filter((a) => a.dataAgenda > dia && a.estado !== 'cancelado');
  for (const a of lista) {
    if (a.dataAgenda !== dia || (a.estado !== 'cancelado' && a.estado !== 'nao_entregue')) continue;
    const minhas = new Set(a.notas.map((n) => nf(n.nfNumero)).filter(Boolean));
    if (!minhas.size) continue;
    const outro = depois.filter((b) => b.id !== a.id && b.notas.some((n) => minhas.has(nf(n.nfNumero)))).sort((x, y) => x.dataAgenda.localeCompare(y.dataAgenda))[0];
    if (outro) r.set(a.id, outro.dataAgenda);
  }
  return r;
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

/**
 * Itens da NF-e (API da contabilidade) só para agendamentos com data a partir deste dia (pedido de 02/12/2026:
 * sem preencher os retroativos).
 */
/**
 * Parte de um agendamento separado (03/12/2026): número da parte (1 = o original) e quantas são, entre os
 * agendamentos carregados. null = não foi separado.
 */
export function parteDoAgendamento(a: Agendamento, lista: Agendamento[]): { n: number; total: number } | null {
  const raiz = a.parteDe ?? a.id;
  const grupo = lista.filter((x) => (x.parteDe ?? x.id) === raiz).sort((x, y) => x.id - y.id);
  if (grupo.length < 2) return null;
  return { n: grupo.findIndex((x) => x.id === a.id) + 1, total: grupo.length };
}

/** Dias para trás que as telas do Agendamento carregam (02/12/2026); mais antigo, só pedindo (Anual, Toda a base). */
export const DIAS_CARREGADOS = 30;

/** Primeiro dia do Relatório de Movimentação de Compras (03/12/2026): sem datas anteriores. */
export const INICIO_MOVIMENTACAO = '2026-12-03';

export const INICIO_NFE = '2026-11-30';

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
 * Cancelados e não entregues não entram.
 */
export function ocupacaoDia(lista: Agendamento[], data: string, j: JanelaRecebimento): OcupacaoDia {
  const limite = limiteDiaMin(j);
  const doDia = lista.filter((a) => a.dataAgenda === data && a.estado !== 'cancelado' && a.estado !== 'nao_entregue').sort((x, y) => x.id - y.id);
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

/** Os 5 horários da baixa, na ordem do dia (26/11/2026). Início e fim da contagem virão do WMS. */
export const HORARIOS: { campo: keyof Pick<Recebimento, 'horaChegada' | 'horaEntradaDescarga' | 'horaInicioContagem' | 'horaFimContagem' | 'horaSaida'>; rotulo: string; curto: string; wms?: boolean }[] = [
  { campo: 'horaChegada', rotulo: 'Horário de chegada', curto: 'Chegada' },
  { campo: 'horaEntradaDescarga', rotulo: 'Entrada para descarga', curto: 'Entrada desc.' },
  { campo: 'horaInicioContagem', rotulo: 'Início da contagem', curto: 'Início cont.', wms: true },
  { campo: 'horaFimContagem', rotulo: 'Fim da contagem', curto: 'Fim cont.', wms: true },
  { campo: 'horaSaida', rotulo: 'Horário de saída', curto: 'Saída' },
];
export type Horarios = Pick<Recebimento, (typeof HORARIOS)[number]['campo']>;
export const HORARIOS_VAZIOS: Horarios = { horaChegada: '', horaEntradaDescarga: '', horaInicioContagem: '', horaFimContagem: '', horaSaida: '' };

export interface CalculoRecebimento {
  /** Chegada → entrada para descarga (espera no pátio). */
  espera: number | null;
  /** Entrada para descarga → saída (tempo de descarga, com a contagem). */
  descarga: number | null;
  /** Entrada para descarga → início da contagem. */
  ateContagem: number | null;
  /** Início → fim da contagem. */
  contagem: number | null;
  /** Fim da contagem → saída. */
  aposContagem: number | null;
  /** Chegada → saída (tempo de operação). */
  total: number | null;
  /** Descarga − previsão do agendamento (positivo = passou da previsão). */
  diferencaPrevisao: number | null;
}

export function calculoRecebimento(r: Horarios, previsaoMin: number | null): CalculoRecebimento {
  const descarga = minutosEntre(r.horaEntradaDescarga, r.horaSaida);
  return {
    espera: minutosEntre(r.horaChegada, r.horaEntradaDescarga),
    descarga,
    ateContagem: minutosEntre(r.horaEntradaDescarga, r.horaInicioContagem),
    contagem: minutosEntre(r.horaInicioContagem, r.horaFimContagem),
    aposContagem: minutosEntre(r.horaFimContagem, r.horaSaida),
    total: minutosEntre(r.horaChegada, r.horaSaida),
    diferencaPrevisao: descarga !== null && previsaoMin ? descarga - previsaoMin : null,
  };
}

/** Recebimento novo, só com o que vem do agendamento (para lançar horários ou marcar recebido direto). */
export const recebimentoBase = (a: Agendamento, data = a.dataAgenda): Recebimento => ({
  data,
  tipoCarga: a.tipoCarga,
  local: a.local,
  tipoRecebimento: '',
  conferente: '',
  nfeValorTotal: null,
  baixaEm: null,
  ...HORARIOS_VAZIOS,
});

// ---------- Etapa da carga no dia (Ao vivo, 26/11/2026) ----------

export type Etapa = 'aguardando' | 'chegou' | 'descarregando' | 'contagem' | 'aguardando_saida' | 'finalizada' | 'nao_entregue' | 'cancelado';
export const NOME_ETAPA: Record<Etapa, string> = {
  aguardando: 'Aguardando chegada',
  chegou: 'No pátio',
  descarregando: 'Descarregando',
  contagem: 'Em contagem',
  aguardando_saida: 'Aguardando saída',
  finalizada: 'Entrega finalizada',
  nao_entregue: 'Não entregue',
  cancelado: 'Cancelado',
};

/**
 * Etapa pelo último horário lançado. Revisão de 27/11/2026: "Entrega finalizada" SÓ com horário de saída.
 * Contagem iniciada e não encerrada = Em contagem; encerrada e sem saída = Aguardando saída (30/11/2026). Marcado Recebido sem horários = No pátio
 * (chegou). Dias anteriores: recebido sem saída lançada conta como finalizada (baixa sem o horário).
 */
export function etapaCarga(a: Agendamento): Etapa {
  if (a.estado === 'cancelado') return 'cancelado';
  if (a.estado === 'nao_entregue') return 'nao_entregue';
  const r = a.recebimento;
  if (r?.horaSaida) return 'finalizada';
  if (a.estado === 'recebido' && a.dataAgenda < hojeSP()) return 'finalizada';
  if (r?.horaFimContagem) return 'aguardando_saida';
  if (r?.horaInicioContagem) return 'contagem';
  if (r?.horaEntradaDescarga) return 'descarregando';
  if (r?.horaChegada || a.estado === 'recebido') return 'chegou';
  return 'aguardando';
}

/** Horário em que a carga entrou na etapa atual (para "há quanto tempo"). */
export function inicioEtapa(a: Agendamento): string | null {
  const r = a.recebimento;
  if (!r) return null;
  return { chegou: r.horaChegada, descarregando: r.horaEntradaDescarga, contagem: r.horaInicioContagem, aguardando_saida: r.horaFimContagem, finalizada: r.horaSaida }[etapaCarga(a) as 'chegou'] || null;
}

/** Situação da carga gravada no banco (estado_carga), a partir da etapa. */
export function estadoCargaDe(a: Agendamento): EstadoCarga {
  const e = etapaCarga(a);
  return e === 'finalizada' ? 'recebida' : e === 'chegou' || e === 'descarregando' || e === 'contagem' || e === 'aguardando_saida' ? 'em_descarga' : 'aguardando';
}

// ---------- Tempo por portão (pedido de 26/11/2026) ----------

/** Portões de um local: "PORTÕES 85/89" → ["85", "89"]. Local sem número fica como está. */
export const portoesDe = (local: string): string[] => {
  const n = local.match(/\d+/g);
  return n ? [...new Set(n)] : local.trim() ? [local.trim()] : [];
};

export interface OcupacaoPortao {
  portao: string;
  limite: number;
  total: number;
  agendamentos: Agendamento[];
  /** Quantos dos agendamentos dividem o tempo com outro portão (local "85/89"). */
  compartilhados: number;
  /** Agendamentos sem previsão de tempo (contam 0). */
  semPrevisao: number;
}

/**
 * Tempo previsto em cada portão no dia: soma SÓ da previsão informada em cada agendamento (decisão de
 * 26/11/2026: sem margem de segurança e sem o tempo padrão; sem previsão conta 0). Cada portão é um box: o
 * limite é a janela útil do dia (fim − início − almoço). Local com dois portões ("85/89") ocupa o tempo inteiro nos dois.
 * `locais` traz os portões cadastrados, para aparecerem mesmo sem agendamento no dia.
 */
export function ocupacaoPortoes(lista: Agendamento[], data: string, j: JanelaRecebimento, locais: string[]): OcupacaoPortao[] {
  const limite = Math.max(0, emMin(j.horarioFinal) - emMin(j.horarioInicial) - j.almocoMin);
  const por = new Map<string, OcupacaoPortao>();
  const pegar = (p: string) => {
    if (!por.has(p)) por.set(p, { portao: p, limite, total: 0, agendamentos: [], compartilhados: 0, semPrevisao: 0 });
    return por.get(p)!;
  };
  for (const l of locais) for (const p of portoesDe(l)) pegar(p);
  for (const a of lista) {
    if (a.dataAgenda !== data || a.estado === 'cancelado' || a.estado === 'nao_entregue') continue;
    const ps = portoesDe(a.local);
    for (const p of ps) {
      const o = pegar(p);
      o.total += a.previsaoMin ?? 0;
      if (!a.previsaoMin) o.semPrevisao++;
      o.agendamentos.push(a);
      if (ps.length > 1) o.compartilhados++;
    }
  }
  return [...por.values()].sort((x, y) => x.portao.localeCompare(y.portao, 'pt-BR', { numeric: true }));
}

/**
 * Valores digitados no formulário do agendamento que viram opção nos Parâmetros (26/11/2026):
 * fornecedor, comprador, portão, veículo, carga, produto de cada nota e quem solicitou.
 */
export function opcoesDigitadas(a: Agendamento): [CampoCadastro, string][] {
  const pares: [CampoCadastro, string][] = [
    ['fornecedores', a.fornecedor],
    ['compradores', a.comprador],
    ['locais', a.local],
    ['tiposVeiculo', a.tipoVeiculo],
    ['tiposCarga', a.tipoCarga],
    ['solicitantes', a.solicitante],
    ...a.notas.map((n): [CampoCadastro, string] => ['tiposProduto', n.tipoProduto]),
  ];
  const vistos = new Set<string>();
  return pares
    .map(([k, v]): [CampoCadastro, string] => [k, v.trim()])
    .filter(([k, v]) => v && v !== 'Vazio' && !vistos.has(`${k}|${v}`) && vistos.add(`${k}|${v}`));
}

// ---------- Tempos por NF (pedido de 26/11/2026) ----------

/**
 * Uma NF com os tempos dela: chegada, entrada para descarga e saída são do carro (recebimento); início e fim
 * da contagem são da própria NF (WMS). Os indicadores de tempo do Dashboard são calculados por NF: cada NF
 * conta uma vez, com os seus volumes.
 */
export interface TempoNF {
  a: Agendamento;
  nota: Nota;
  volumes: number;
  calc: CalculoRecebimento;
}

export function temposPorNF(lista: Agendamento[]): TempoNF[] {
  return lista.flatMap((a) =>
    a.recebimento
      ? a.notas.map((nota) => ({
          a,
          nota,
          volumes: nota.quantidade,
          calc: calculoRecebimento(
            { ...a.recebimento!, horaInicioContagem: nota.horaInicioContagem ?? '', horaFimContagem: nota.horaFimContagem ?? '' },
            a.previsaoMin,
          ),
        }))
      : [],
  );
}

/** Etapas do recebimento na ordem do dia, para os indicadores de tempo. */
export const ETAPAS_TEMPO: { campo: 'espera' | 'ateContagem' | 'contagem' | 'aposContagem'; rotulo: string; de: string }[] = [
  // Nomes definidos em 26/11/2026.
  { campo: 'espera', rotulo: 'Tempo no Pátio', de: 'chegada → entrada para descarga' },
  { campo: 'ateContagem', rotulo: 'Tempo de Descarregamento', de: 'entrada para descarga → início da contagem' },
  { campo: 'contagem', rotulo: 'Tempo de Contagem', de: 'início → fim da contagem (WMS)' },
  { campo: 'aposContagem', rotulo: 'Tempo até Saída (após contagem)', de: 'fim da contagem → saída' },
];

/** Faixas de volumes por NF, para mostrar como o volume pesa no tempo. */
export const FAIXAS_VOLUME: { rotulo: string; ate: number }[] = [
  { rotulo: 'Até 50', ate: 50 },
  { rotulo: '51 a 200', ate: 200 },
  { rotulo: '201 a 500', ate: 500 },
  { rotulo: '501 a 1.000', ate: 1000 },
  { rotulo: 'Acima de 1.000', ate: Infinity },
];
