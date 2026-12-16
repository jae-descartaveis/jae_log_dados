import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { emLotes, sessaoSig, type LinhaSig } from '@/lib/comum/sig2000';
import { hojeSP } from '@/lib/compras/coleta';

/**
 * Parcial de Vendas: o dia de hoje, lido ao vivo no SIG2000. Desde 16/12/2026 reproduz o Gerencial do SIG (menu 516),
 * colunas "Pedidos a Faturar" + "Vendas" (conferido pedido a pedido contra o print da supervisão Viviane às 14h:
 * 27 pedidos, R$ 36.924,28 no 516 contra R$ 36.925,00 aqui):
 *  - Vendas (faturados) = notas emitidas hoje (gerencial de vendas, a mesma fonte do faturado do Painel), por
 *    vendedora, separadas em Papel e Padrão pelos itens.
 *  - Pedidos a faturar = pedidos de venda com emissão hoje ainda sem nota, em qualquer status (inclusive no crédito e
 *    os feitos em dias anteriores que o SIG regravou com a data de hoje), somando item a item a quantidade LIBERADA ×
 *    (preço unitário − desconto em valor). Pedido bloqueado sem nada liberado conta na quantidade com valor zero.
 *    Ficam fora: faturados e faturados parciais (PED_OK 5, 6: já estão nas notas), reprovados (7, 8, 9), bonificação
 *    (PED_TIPO B), transferências (vendedora com TRANSFER no nome) e pedidos para a própria JAE.
 * Os valores de cada pedido ficam guardados no banco (vd_pedidos_lib, chave pedido + valor liberado) e servem a todos:
 * uma atualização só lê os itens dos pedidos novos ou com liberação alterada.
 */

export interface PedidosHoje {
  dia: string;
  lidoEm: string;
  /** Pedidos a faturar e notas de hoje (contagem). */
  pedidos: number;
  notas: number;
  semItens: number;
  /** Pedidos a faturar, por vendedora (nome do SIG): [Padrão, Papel, nº de pedidos]. */
  porVendedora: Record<string, [number, number, number]>;
  /** Faturados (notas de hoje), por vendedora: [Padrão, Papel, nº de notas]. */
  faturados: Record<string, [number, number, number]>;
}

const EXCLUIDOS_OK = new Set([5, 6, 7, 8, 9]);


export async function lerPedidosHoje(sb: SupabaseClient): Promise<PedidosHoje> {
  const dia = hojeSP();
  const diaSig = dia.split('-').reverse().join('-');
  const sig = await sessaoSig();
  const cab: LinhaSig[] = [];
  for (let p = 1; p <= 50; p++) {
    const r = await sig.pagina('vendas_pedidos_consulta', { dataInicio: diaSig, dataFim: diaSig, qtde: '2000', pagina: String(p) });
    cab.push(...r.linhas);
    if (r.brutas < 2000) break;
  }
  const validos = cab.filter(
    (p) =>
      p.PED_TIPO !== 'B' &&
      !EXCLUIDOS_OK.has(Number(p.PED_OK)) &&
      !/TRANSFER/i.test(String(p.VEN_NOME ?? '')) &&
      !/^JAE ILHA DESCARTAVEIS/i.test(String(p.CLI_RAZ ?? '')),
  );

  const [{ data: chamex, error: e1 }, { data: guardados, error: e2 }] = await Promise.all([
    sb.from('vd_chamex').select('codigo'),
    sb.from('vd_pedidos_lib').select('pedido, liberado, padrao, papel').eq('data', dia),
  ]);
  if (e1) throw new Error(`vd_chamex: ${e1.message}`);
  if (e2) throw new Error(`vd_pedidos_lib: ${e2.message}`);
  const papel = new Set((chamex ?? []).map((c) => String(c.codigo).trim()));
  const chave = (ped: unknown, total: unknown) => `${Number(ped)}|${Number(total).toFixed(2)}`;
  const cache = new Map((guardados ?? []).map((g) => [chave(g.pedido, g.liberado), [Number(g.padrao), Number(g.papel)] as [number, number]]));

  const novos: { pedido: number; liberado: number; data: string; padrao: number; papel: number }[] = [];
  let semItens = 0;
  const divisao = await emLotes(validos, 8, async (p): Promise<[number, number]> => {
    const liberado = Number(p.PED_VALLIB) || 0;
    // Nada liberado (bloqueado): entra com zero, sem ler os itens.
    if (liberado <= 0) return [0, 0];
    const k = chave(p.PED_NUM, liberado);
    const ja = cache.get(k);
    if (ja) return ja;
    try {
      const itens = (await sig.consultar('vendas_pedidos_itens', { pedido: String(p.PED_NUM), qtde: '2000' })).filter((i) => i.PED_NUM == null || String(i.PED_NUM) === String(p.PED_NUM));
      if (!itens.length) throw new Error('sem itens');
      let S = 0,
        P = 0;
      for (const i of itens) {
        // Como no menu 516: quantidade liberada × (unitário − desconto em valor).
        const v = (Number(i.PED_QTDLIB) || 0) * ((Number(i.PED_UNITARIO) || 0) - (Number(i.DESCONTO_VALOR) || 0));
        if (papel.has(String(i.PRO_OUTRO ?? '').trim())) P += v;
        else S += v;
      }
      novos.push({ pedido: Number(p.PED_NUM), liberado: Number(liberado.toFixed(2)), data: dia, padrao: S, papel: P });
      return [S, P];
    } catch {
      semItens++;
      return [liberado, 0];
    }
  });
  if (novos.length) {
    const { error } = await sb.from('vd_pedidos_lib').upsert(novos, { onConflict: 'pedido,liberado' });
    if (error) throw new Error(`vd_pedidos_lib: ${error.message}`);
  }

  const porVendedora: PedidosHoje['porVendedora'] = {};
  validos.forEach((p, i) => {
    const n = String(p.VEN_NOME ?? 'SEM VENDEDORA').trim();
    const o = (porVendedora[n] ??= [0, 0, 0]);
    o[0] += divisao[i][0];
    o[1] += divisao[i][1];
    o[2]++;
  });

  // Faturados: notas de hoje no gerencial de vendas (mesma regra do robô do faturado).
  const faturados: PedidosHoje['faturados'] = {};
  const notas = new Set<string>();
  for (let p = 1; p <= 100; p++) {
    const r = await sig.pagina('gerencial_vendas', { dataInicio: diaSig, dataFim: diaSig, tipoData: 'emissao', qtde: '400', pagina: String(p) });
    for (const l of r.linhas) {
      const n = String(l.VEN_NOME ?? '').trim();
      if (!n || l.CLI_COD == null) continue;
      const o = (faturados[n] ??= [0, 0, 0]);
      const v = Number(l.SUM_VENDA) || 0;
      if (papel.has(String(l.PRO_OUTRO ?? '').trim())) o[1] += v;
      else o[0] += v;
      const doc = `${n}|${l.NFS_DOC}`;
      if (!notas.has(doc)) {
        notas.add(doc);
        o[2]++;
      }
    }
    if (r.brutas < 400) break;
  }
  return { dia, lidoEm: new Date().toISOString(), pedidos: validos.length, notas: notas.size, semItens, porVendedora, faturados };
}
