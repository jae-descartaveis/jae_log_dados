import type { SupabaseClient } from '@supabase/supabase-js';
import type { LinhaMovimentacao, NotaMovimentacao, SituacaoNfe } from './movimentacao';
import { numeroNf, semelhancaFornecedor } from './nfe';
import { somarDias } from './regras';

/**
 * Leitura do banco do Relatório de Movimentação (03/12/2026), só no servidor: NF-e já sincronizadas pelo robô
 * (ag_nfe). Lê só o dia pedido e só o que a tela precisa (baixo consumo).
 */

const COLUNAS_NFE = 'chave,numero,emissao,emitente_nome,emitente_fantasia,emitente_uf,valor,valor_produtos,icms,icms_st,ipi,frete,outras,desconto,cancelada,itens_em';
interface LinhaNfe {
  chave: string;
  numero: number;
  emissao: string;
  emitente_nome: string | null;
  emitente_fantasia: string | null;
  emitente_uf: string | null;
  valor: number | null;
  valor_produtos: number | null;
  icms: number | null;
  icms_st: number | null;
  ipi: number | null;
  frete: number | null;
  outras: number | null;
  desconto: number | null;
  cancelada: boolean;
  itens_em: string | null;
}

const v = (x: unknown) => (x === null || x === undefined ? 0 : Number(x));

/** Colunas no padrão do SIG: Vend., ICMS não apropriado e IPI apropriado sem equivalente no XML (0); o IPI da nota vai em "IPI não apropriado". */
function paraLinha(n: LinhaNfe): LinhaMovimentacao {
  return {
    chave: n.chave,
    documento: String(n.numero).padStart(6, '0'),
    emissao: n.emissao,
    fornecedor: (n.emitente_nome ?? '').toUpperCase(),
    uf: n.emitente_uf ?? '',
    produtos: v(n.valor_produtos),
    icms: v(n.icms),
    icmsNaoApro: 0,
    icmsSt: v(n.icms_st),
    ipi: 0,
    ipiNaoApro: v(n.ipi),
    frete: v(n.frete),
    outras: v(n.outras),
    descontos: v(n.desconto),
    total: v(n.valor),
  };
}

/**
 * NF-e de cada nota dos agendamentos do dia (cancelados e não entregues ficam de fora): mesmo número, emissão
 * perto da data e emitente mais parecido com o fornecedor (como procurarNfe, mas em lote: 3 consultas por dia).
 */
export async function notasDoDia(sb: SupabaseClient, dia: string): Promise<NotaMovimentacao[]> {
  const { data: ags, error: e1 } = await sb
    .from('ag_agendamentos')
    .select('id, fornecedor, estado, ag_notas(nf_numero, ordem)')
    .eq('data_agenda', dia)
    .not('estado', 'in', '(cancelado,nao_entregue)');
  if (e1) throw new Error(e1.message);
  const notas = (ags ?? []).flatMap((a) =>
    [...((a.ag_notas ?? []) as { nf_numero: string | null; ordem: number }[])]
      .sort((x, y) => x.ordem - y.ordem)
      .filter((n) => numeroNf(n.nf_numero))
      .map((n) => ({ agendamentoId: Number(a.id), fornecedor: a.fornecedor as string, nf: n.nf_numero as string, numero: numeroNf(n.nf_numero)! })),
  );
  if (!notas.length) return [];
  const [{ data: nfes, error: e2 }, { data: rels, error: e3 }] = await Promise.all([
    sb
      .from('ag_nfe')
      .select(COLUNAS_NFE)
      .in('numero', [...new Set(notas.map((n) => n.numero))])
      .gte('emissao', somarDias(dia, -60))
      .lte('emissao', somarDias(dia, 7)),
    sb.from('ag_relatorios_movimentacao').select('chaves').eq('data_de', dia),
  ]);
  if (e2) throw new Error(e2.message);
  if (e3) throw new Error(e3.message);
  const relatadas = new Set((rels ?? []).flatMap((r) => r.chaves as string[]));
  return notas.map((n) => {
    const cand = ((nfes ?? []) as LinhaNfe[])
      .filter((x) => x.numero === n.numero)
      .map((x) => ({ x, s: semelhancaFornecedor(n.fornecedor, x.emitente_nome, x.emitente_fantasia) }))
      .sort((a, b) => b.s - a.s || Number(a.x.cancelada) - Number(b.x.cancelada) || b.x.emissao.localeCompare(a.x.emissao));
    const nfe = cand[0]?.x;
    const situacao: SituacaoNfe = !nfe ? 'sem_nfe' : nfe.cancelada ? 'cancelada' : !nfe.itens_em || nfe.icms === null ? 'sem_xml' : 'ok';
    return { agendamentoId: n.agendamentoId, nf: n.nf, situacao, linha: nfe ? paraLinha(nfe) : null, relatada: !!nfe && relatadas.has(nfe.chave) };
  });
}

/** Linhas das NF-e escolhidas, na ordem pedida (para o relatório e para congelar no histórico). */
export async function linhasDasChaves(sb: SupabaseClient, chaves: string[]): Promise<LinhaMovimentacao[]> {
  if (!chaves.length) return [];
  const { data, error } = await sb.from('ag_nfe').select(COLUNAS_NFE).in('chave', chaves);
  if (error) throw new Error(error.message);
  const por = new Map(((data ?? []) as LinhaNfe[]).filter((n) => !n.cancelada).map((n) => [n.chave, paraLinha(n)]));
  return chaves.map((c) => por.get(c)).filter((l): l is LinhaMovimentacao => !!l);
}
