import * as XLSX from 'xlsx';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Planilha da BASE COMPLETA do Agendamento (26/11/2026). Sem import de Next: montada NO NAVEGADOR pelo botão
 * "Exportar base completa" em Parâmetros (o arquivo, ~7 MB, passa do limite de resposta da Vercel) e pelo
 * comando scripts/agendamento/exportar-base.ts.
 *  - "Notas": uma linha por nota fiscal, com o agendamento, a baixa e a contagem do WMS na mesma linha (análise);
 *  - uma aba por tabela do banco (ag_*), com os nomes originais das colunas (cópia de segurança completa).
 * O token do WMS (ag_wms_token) não entra.
 */
type Linha = Record<string, unknown>;

async function todas(sb: SupabaseClient, tabela: string, ordem: string): Promise<Linha[]> {
  const r: Linha[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from(tabela).select('*').order(ordem).range(de, de + 999);
    if (error) throw new Error(`${tabela}: ${error.message}`);
    r.push(...((data ?? []) as Linha[]));
    if ((data ?? []).length < 1000) return r;
  }
}

/** AAAA-MM-DD → data do Excel (meio-dia, para não mudar de dia com o fuso). */
const data = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00`) : v || null);
const dataHora = (v: unknown) => (typeof v === 'string' && v ? new Date(v) : null);
const NOME_ESTADO: Record<string, string> = { agendado: 'Agendado', recebido: 'Recebido', nao_entregue: 'Não entregue', cancelado: 'Cancelado' };


/** Monta o .xlsx da base completa (compactado). */
export async function planilhaBaseCompleta(sb: SupabaseClient): Promise<Uint8Array<ArrayBuffer>> {
  const [ags, notas, recs, equipe, conferentes, cadastros, parametros, sinc] = await Promise.all([
    todas(sb, 'ag_agendamentos', 'id'),
    todas(sb, 'ag_notas', 'id'),
    todas(sb, 'ag_recebimentos', 'agendamento_id'),
    todas(sb, 'ag_equipe_dia', 'dia'),
    todas(sb, 'ag_conferentes', 'nome'),
    todas(sb, 'ag_cadastros', 'tipo'),
    todas(sb, 'ag_parametros', 'id'),
    todas(sb, 'ag_wms_sincronizacao', 'dia'),
  ]);

  const agPor = new Map(ags.map((a) => [Number(a.id), a]));
  const recPor = new Map(recs.map((r) => [Number(r.agendamento_id), r]));
  const analise = notas
    .slice()
    .sort((x, y) => String(agPor.get(Number(x.agendamento_id))?.data_agenda ?? '').localeCompare(String(agPor.get(Number(y.agendamento_id))?.data_agenda ?? '')) || Number(x.agendamento_id) - Number(y.agendamento_id) || Number(x.ordem) - Number(y.ordem))
    .map((n) => {
      const a = agPor.get(Number(n.agendamento_id)) ?? {};
      const r = recPor.get(Number(n.agendamento_id)) ?? {};
      return {
        Senha: a.senha,
        'Data agendada': data(a.data_agenda),
        'Data do contato': data(a.data_contato),
        Fornecedor: a.fornecedor,
        Comprador: a.comprador,
        Portão: a.local,
        'Tipo de veículo': a.tipo_veiculo,
        'Tipo de carga': a.tipo_carga,
        Situação: NOME_ESTADO[String(a.estado)] ?? a.estado,
        'Previsão do agendamento (min)': a.previsao_min,
        'Nota nº': Number(n.ordem) + 1,
        OC: n.ordem_compra,
        NF: n.nf_numero,
        Produto: n.tipo_produto,
        Volumes: n.quantidade === null ? null : Number(n.quantidade),
        'Peso (kg)': n.peso_kg === null ? null : Number(n.peso_kg),
        XML: n.xml ? 'Sim' : 'Não',
        'Tempo da nota (min)': n.previsao_min,
        'Início contagem (WMS)': n.hora_inicio_contagem || null,
        'Fim contagem (WMS)': n.hora_fim_contagem || null,
        Chegada: r.hora_chegada || null,
        'Entrada para descarga': r.hora_entrada_descarga || null,
        Saída: r.hora_saida || null,
        'Data do recebimento': data(r.data),
        'Baixa lançada em': dataHora(r.baixa_em),
        Conferente: r.conferente || null,
        'Tipo de recebimento': r.tipo_recebimento || null,
        'Valor NF-e (R$)': r.nfe_valor_total === null || r.nfe_valor_total === undefined ? null : Number(r.nfe_valor_total),
        'Quem solicitou': a.solicitante,
        Reagendamentos: Array.isArray(a.reagendamentos) && a.reagendamentos.length ? (a.reagendamentos as string[]).join(', ') : null,
        'Fora dos indicadores': a.fora_indicadores ? 'Sim' : 'Não',
        Observação: a.motivo_cancelamento,
        'ID do agendamento': a.id,
        'Índice no sistema antigo': a.legado_indice,
      };
    });

  const wb = XLSX.utils.book_new();
  const aba = (nome: string, linhas: Linha[]) => {
    const ws = XLSX.utils.json_to_sheet(linhas.length ? linhas : [{ '(vazio)': '' }], { cellDates: true, dateNF: 'dd/mm/yyyy' });
    XLSX.utils.book_append_sheet(wb, ws, nome);
  };
  // Datas e listas das tabelas em texto simples (cópia fiel do banco).
  const cru = (l: Linha[]) => l.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : v])));
  aba('Notas', analise);
  aba('ag_agendamentos', cru(ags));
  aba('ag_notas', cru(notas));
  aba('ag_recebimentos', cru(recs));
  aba('ag_equipe_dia', cru(equipe));
  aba('ag_conferentes', cru(conferentes));
  aba('ag_cadastros', cru(cadastros));
  aba('ag_parametros', cru(parametros));
  aba('ag_wms_sincronizacao', cru(sinc));

  const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer;
  return new Uint8Array(bytes);
}
