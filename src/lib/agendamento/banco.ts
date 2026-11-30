import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Agendamento, Cadastros, CampoCadastro, Conferente, JanelaRecebimento, Nota, Recebimento } from './tipos';

/**
 * Leitura do Agendamento no banco (tabelas ag_*, migração 0019). Substituiu os dados fictícios do protótipo
 * em 25/11/2026. O RLS libera a leitura para quem tem papel no Agendamento.
 */

/** Tipo da lista no banco (ag_cadastros.tipo) → campo em Cadastros. Conferentes ficam em ag_conferentes (migração 0024). */
export const TIPOS_CADASTRO: Record<CampoCadastro, string> = {
  tiposVeiculo: 'tipo_veiculo',
  tiposProduto: 'tipo_produto',
  tiposCarga: 'tipo_carga',
  locais: 'local',
  compradores: 'comprador',
  tiposRecebimento: 'tipo_recebimento',
  fornecedores: 'fornecedor',
  solicitantes: 'solicitante',
};

/** Ordem fixa das opções de "quem solicitou" (decisão de 25/11/2026); nomes de comprador e novos vêm depois. */
export const SOLICITANTES_BASE = ['Whatsapp', 'Whatsapp Fornecedor', 'Whatsapp JAE', 'Whatsapp Transportadora', 'Fora de Agendamento', 'Coleta', 'Vazio'];

export const JANELA_PADRAO: JanelaRecebimento = { horarioInicial: '07:00', horarioFinal: '15:00', almocoMin: 60, margemSegurancaMin: 15, boxes: 3, tempoPorBoxMin: 40 };

async function todas<T>(sb: SupabaseClient, tabela: string, colunas: string, ordem: string): Promise<T[]> {
  const r: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from(tabela).select(colunas).order(ordem).range(de, de + 999);
    if (error) throw new Error(`Erro ao ler ${tabela}: ${error.message}`);
    r.push(...((data ?? []) as T[]));
    if ((data ?? []).length < 1000) return r;
  }
}

interface LinhaAg {
  id: number;
  senha: string;
  data_agenda: string;
  data_contato: string;
  fornecedor: string;
  comprador: string;
  tipo_veiculo: string;
  tipo_carga: string;
  local: string;
  previsao_min: number | null;
  solicitante: string;
  solicita_original: string | null;
  estado: Agendamento['estado'];
  estado_carga: Agendamento['estadoCarga'];
  reagendamentos: string[] | null;
  fora_indicadores: boolean;
  motivo_cancelamento: string | null;
}
interface LinhaNota {
  agendamento_id: number;
  ordem: number;
  ordem_compra: string;
  nf_numero: string | null;
  tipo_produto: string;
  quantidade: number;
  peso_kg: number;
  xml: boolean;
  hora_inicio_contagem: string;
  hora_fim_contagem: string;
  hora_fim_wms: string;
  previsao_min: number | null;
  valor_nfe: number | null;
  conferente: string;
}
interface LinhaRec {
  agendamento_id: number;
  data: string;
  tipo_carga: string;
  local: string;
  tipo_recebimento: string;
  conferente: string;
  hora_chegada: string;
  hora_entrada_descarga: string;
  hora_inicio_contagem: string;
  hora_fim_contagem: string;
  hora_saida: string;
  baixa_em: string | null;
  nfe_valor_total: number | null;
}

export async function carregarAgendamento(sb: SupabaseClient): Promise<{ lista: Agendamento[]; cadastros: Cadastros; janela: JanelaRecebimento; conferentes: Conferente[] }> {
  const [ags, notas, recs, cads, par, confs] = await Promise.all([
    todas<LinhaAg>(sb, 'ag_agendamentos', 'id,senha,data_agenda,data_contato,fornecedor,comprador,tipo_veiculo,tipo_carga,local,previsao_min,solicitante,solicita_original,estado,estado_carga,reagendamentos,fora_indicadores,motivo_cancelamento', 'id'),
    todas<LinhaNota>(sb, 'ag_notas', 'agendamento_id,ordem,ordem_compra,nf_numero,tipo_produto,quantidade,peso_kg,xml,hora_inicio_contagem,hora_fim_contagem,hora_fim_wms,previsao_min,valor_nfe,conferente', 'id'),
    todas<LinhaRec>(sb, 'ag_recebimentos', 'agendamento_id,data,tipo_carga,local,tipo_recebimento,conferente,hora_chegada,hora_entrada_descarga,hora_inicio_contagem,hora_fim_contagem,hora_saida,baixa_em,nfe_valor_total', 'agendamento_id'),
    todas<{ tipo: string; valor: string; ativo: boolean }>(sb, 'ag_cadastros', 'tipo,valor,ativo', 'valor').then((l) => l.filter((x) => x.ativo)),
    sb.from('ag_parametros').select('*').eq('id', 1).maybeSingle(),
    sb.from('ag_conferentes').select('nome, usuario_wms, ativo, padrao, almoco_inicio, almoco_fim').order('nome'),
  ]);

  const notasPor = new Map<number, Nota[]>();
  for (const n of notas.sort((a, b) => a.ordem - b.ordem)) {
    const l = notasPor.get(n.agendamento_id) ?? [];
    l.push({ ordemCompra: n.ordem_compra, nfNumero: n.nf_numero, tipoProduto: n.tipo_produto, quantidade: Number(n.quantidade), pesoKg: Number(n.peso_kg), xml: n.xml, horaInicioContagem: n.hora_inicio_contagem, horaFimContagem: n.hora_fim_contagem, horaFimWms: n.hora_fim_wms ?? '', previsaoMin: n.previsao_min, valorNfe: n.valor_nfe === null ? null : Number(n.valor_nfe), conferente: n.conferente ?? '' });
    notasPor.set(n.agendamento_id, l);
  }
  const recPor = new Map<number, Recebimento>(
    recs.map((r) => [
      r.agendamento_id,
      {
        data: r.data,
        tipoCarga: r.tipo_carga,
        local: r.local,
        tipoRecebimento: r.tipo_recebimento,
        conferente: r.conferente,
        horaChegada: r.hora_chegada,
        horaEntradaDescarga: r.hora_entrada_descarga,
        horaInicioContagem: r.hora_inicio_contagem,
        horaFimContagem: r.hora_fim_contagem,
        horaSaida: r.hora_saida,
        baixaEm: r.baixa_em,
        nfeValorTotal: r.nfe_valor_total === null ? null : Number(r.nfe_valor_total),
      },
    ]),
  );
  const lista: Agendamento[] = ags.map((a) => ({
    id: Number(a.id),
    senha: a.senha,
    dataAgenda: a.data_agenda,
    dataContato: a.data_contato,
    fornecedor: a.fornecedor,
    comprador: a.comprador,
    tipoVeiculo: a.tipo_veiculo,
    tipoCarga: a.tipo_carga,
    local: a.local,
    previsaoMin: a.previsao_min,
    notas: notasPor.get(Number(a.id)) ?? [],
    solicitante: a.solicitante,
    solicitaOriginal: a.solicita_original,
    estado: a.estado,
    estadoCarga: a.estado_carga,
    recebimento: recPor.get(Number(a.id)) ?? null,
    reagendamentos: a.reagendamentos ?? [],
    foraIndicadores: a.fora_indicadores,
    motivoCancelamento: a.motivo_cancelamento,
  }));

  const cadastros = { ...Object.fromEntries((Object.keys(TIPOS_CADASTRO) as CampoCadastro[]).map((k) => [k, [] as string[]])), conferentes: [] } as unknown as Cadastros;
  const campoDe = new Map(Object.entries(TIPOS_CADASTRO).map(([k, v]) => [v, k as keyof Cadastros]));
  for (const c of cads) {
    const k = campoDe.get(c.tipo);
    if (k) cadastros[k].push(c.valor);
  }
  for (const k of Object.keys(cadastros) as (keyof Cadastros)[]) cadastros[k].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const conferentes: Conferente[] = (confs.data ?? []).map((c) => ({
    nome: c.nome as string,
    usuarioWms: c.usuario_wms as string,
    ativo: c.ativo as boolean,
    padrao: c.padrao !== false,
    almocoInicio: (c.almoco_inicio as string) ?? '',
    almocoFim: (c.almoco_fim as string) ?? '',
  }));
  cadastros.conferentes = conferentes.filter((c) => c.ativo).map((c) => c.nome);
  // Solicitantes: as opções fixas primeiro, na ordem combinada; depois compradores e os digitados.
  cadastros.solicitantes = [...SOLICITANTES_BASE, ...cadastros.solicitantes.filter((x) => !SOLICITANTES_BASE.includes(x))];

  const p = par.data as { horario_inicial: string; horario_final: string; almoco_min: number; margem_min: number; boxes: number; tempo_box_min: number } | null;
  const janela: JanelaRecebimento = p
    ? { horarioInicial: p.horario_inicial, horarioFinal: p.horario_final, almocoMin: p.almoco_min, margemSegurancaMin: p.margem_min, boxes: p.boxes, tempoPorBoxMin: p.tempo_box_min }
    : JANELA_PADRAO;
  return { lista, cadastros, janela, conferentes };
}
