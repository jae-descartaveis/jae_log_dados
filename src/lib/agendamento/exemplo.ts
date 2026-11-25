/**
 * DADOS DE EXEMPLO, FICTÍCIOS, só para o protótipo visual do Agendamento.
 * Nenhum nome de fornecedor, comprador ou conferente aqui é real (ver memória "dados privados").
 * Sai quando as telas passarem a ler do banco / SIG2000.
 */
import { somarDias } from './regras';
import type { Agendamento, Cadastros, JanelaRecebimento, Nota } from './tipos';

export const CADASTROS_EXEMPLO: Cadastros = {
  tiposVeiculo: ['Caminhão', 'Carreta', 'Truck', 'Van', 'Utilitário'],
  tiposProduto: ['Copo', 'Papel toalha', 'Papel higiênico', 'Detergente', 'Desinfetante', 'Saco plástico', 'Luvas', 'Vassouras', 'Potes', 'Material de escritório'],
  tiposCarga: ['Batida', 'Paletizada', 'Mista'],
  locais: ['Portão 1', 'Portão 2', 'Doca 3'],
  compradores: ['Comprador A', 'Comprador B', 'Comprador C'],
  conferentes: ['Conferente 1', 'Conferente 2', 'Conferente 3'],
  tiposRecebimento: ['Próprio', 'Terceirizado'],
  fornecedores: [
    'ALFA EMBALAGENS LTDA',
    'BETA QUIMICA INDUSTRIAL LTDA',
    'GAMA PAPEIS E CELULOSE LTDA',
    'DELTA PLASTICOS LTDA',
    'EPSILON HIGIENE E LIMPEZA LTDA',
    'ZETA DESCARTAVEIS LTDA',
    'ETA ARTEFATOS DE PAPEL LTDA',
    'TETA UTILIDADES DOMESTICAS LTDA',
  ],
};

export const JANELA_EXEMPLO: JanelaRecebimento = {
  horarioInicial: '07:00',
  horarioFinal: '15:00',
  almocoMin: 60,
  margemSegurancaMin: 15,
  boxes: 3,
  tempoPorBoxMin: 40,
};

/**
 * Lista fictícia em torno de hoje, seguindo a rotina real: a baixa é lançada no dia seguinte.
 * Há 3 dias: um recebido e um sem baixa (não chegou, precisa reagendar). Anteontem: recebidos.
 * Ontem: um com baixa já lançada hoje e dois aguardando baixa. Hoje em diante: agendados.
 */
export function agendamentosExemplo(hoje: string): Agendamento[] {
  const c = CADASTROS_EXEMPLO;
  const linhas: [number, number, number, number, number, number, number | null, Agendamento['estado']][] = [
    // [dia relativo, fornecedor, produto, volumes, peso, local, valor NF, estado]
    [-3, 5, 8, 70, 332.5, 2, null, 'agendado'],
    [-3, 3, 5, 32, 470, 1, 3120, 'recebido'],
    [-2, 0, 0, 920, 2751.8, 0, 18420.5, 'recebido'],
    [-2, 1, 3, 1007, 10379.62, 1, 29235, 'recebido'],
    [-1, 2, 1, 155, 484.22, 0, 6942, 'recebido'],
    [-1, 6, 2, 664, 2991.42, 2, 12880.4, 'agendado'],
    [-1, 0, 0, 360, 1608, 0, 9810, 'agendado'],
    [0, 1, 4, 255, 1511.02, 1, null, 'agendado'],
    [0, 4, 6, 123, 196.54, 2, 2310.75, 'agendado'],
    [0, 7, 7, 110, 661.37, 0, 4877.2, 'agendado'],
    [0, 3, 5, 12, 127, 1, null, 'cancelado'],
    [1, 2, 1, 22, 68.72, 0, null, 'agendado'],
    [1, 6, 2, 640, 13312, 1, null, 'agendado'],
    [2, 4, 9, 11, 96.87, 0, null, 'agendado'],
    [3, 0, 0, 1900, 0, 1, null, 'agendado'],
    [6, 7, 7, 120, 0, 2, null, 'agendado'],
  ];
  // Agendamentos com mais de uma nota (mesmo carro): índice da linha → notas extras.
  const EXTRAS: Record<number, number> = { 4: 1, 8: 2, 9: 1, 12: 2 };
  return linhas.map(([dia, f, p, qtd, peso, local, valor, estado], i) => {
    const dataAgenda = somarDias(hoje, dia);
    const recebido = estado === 'recebido';
    const primeira: Nota = {
      ordemCompra: String(23300 + i * 17),
      nfNumero: valor !== null || i % 2 === 0 ? String(100100 + i * 211) : null,
      nfValor: valor,
      tipoProduto: c.tiposProduto[p],
      quantidade: qtd,
      pesoKg: peso,
      xml: valor !== null,
    };
    // Notas extras: a 1ª repete a OC (outro produto da mesma compra), as demais têm OC própria.
    const extras: Nota[] = Array.from({ length: EXTRAS[i] ?? 0 }, (_, k) => ({
      ordemCompra: k === 0 ? primeira.ordemCompra : String(23300 + i * 17 + 5 + k),
      nfNumero: primeira.nfNumero ? String(Number(primeira.nfNumero) + k + 1) : null,
      nfValor: valor !== null ? Math.round(valor * (0.3 + 0.2 * k)) : null,
      tipoProduto: c.tiposProduto[(p + 3 + k * 2) % c.tiposProduto.length],
      quantidade: Math.max(1, Math.round(qtd / (k + 3))),
      pesoKg: Math.round((peso / (k + 3)) * 100) / 100,
      xml: valor !== null,
    }));
    return {
      id: i + 1,
      senha: String(18460 + i * 3137).slice(0, 5),
      dataAgenda,
      dataContato: somarDias(dataAgenda, -2 - (i % 3)),
      fornecedor: c.fornecedores[f],
      comprador: c.compradores[i % 3],
      tipoVeiculo: c.tiposVeiculo[i % 4],
      tipoCarga: c.tiposCarga[i % 2],
      local: c.locais[local],
      previsaoMin: i % 4 === 0 ? 60 : null,
      notas: [primeira, ...extras],
      solicitante: i % 2 === 0 ? 'fornecedor' : 'jae',
      canal: i % 5 === 0 ? 'email' : 'whatsapp',
      estado,
      estadoCarga: recebido ? 'recebida' : 'aguardando',
      recebimento: recebido
        ? {
            data: dataAgenda,
            tipoCarga: c.tiposCarga[i % 2],
            local: c.locais[local],
            tipoRecebimento: c.tiposRecebimento[i % 2],
            conferente: c.conferentes[i % 3],
            placa: `ABC${1000 + i * 7}`.slice(0, 7),
            horaEntrada: `0${7 + (i % 3)}:1${i % 6}`,
            horaInicioDescarga: `0${7 + (i % 3)}:3${i % 6}`,
            horaFimDescarga: `0${8 + (i % 2)}:0${i % 6}`,
            pallets: Math.ceil(qtd / 60),
            nfeValorTotal: valor !== null ? valor + extras.reduce((s, n) => s + (n.nfValor ?? 0), 0) : null,
          }
        : null,
      // Um dos de hoje já foi reagendado uma vez (não chegou há 2 dias).
      reagendamentos: dia === 0 && f === 1 ? [somarDias(dataAgenda, -2)] : [],
    };
  });
}
