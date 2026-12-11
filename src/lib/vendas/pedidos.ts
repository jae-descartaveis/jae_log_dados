import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { emLotes, sessaoSig, type LinhaSig } from '@/lib/comum/sig2000';
import { hojeSP } from '@/lib/compras/coleta';

/**
 * Parcial de Vendas (11/12/2026): pedidos de venda emitidos hoje no SIG2000, lidos ao vivo pelo servidor (antes era o
 * conector na conta de quem abria o artefato). Regras do artefato:
 *  - ficam fora bonificação (PED_TIPO B), reprovados no financeiro, crédito ou estoque (PED_OK 7, 8, 9), transferências
 *    (vendedora com TRANSFER no nome) e pedidos para a própria JAE (cliente começando com JAE ILHA DESCARTAVEIS);
 *    todos os outros status entram (digitado, bloqueado, expedição, montagem de carga, faturado);
 *  - Papel e Padrão vêm dos itens de cada pedido (código Chamex = Papel); se os itens não vêm, o pedido inteiro vai
 *    para Padrão (e a tela mostra quantos foram assim).
 * Os itens de cada pedido ficam guardados no banco (vd_pedidos_itens, chave pedido + total) e servem a todos os
 * usuários: uma atualização só lê os itens dos pedidos novos ou alterados.
 */

export interface PedidosHoje {
  dia: string;
  lidoEm: string;
  pedidos: number;
  semItens: number;
  /** Por vendedora (nome do SIG): [Padrão, Papel, nº de pedidos]. */
  porVendedora: Record<string, [number, number, number]>;
}

const EXCLUIDOS_OK = new Set([7, 8, 9]);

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
    sb.from('vd_pedidos_itens').select('pedido, total, padrao, papel').eq('data', dia),
  ]);
  if (e1) throw new Error(`vd_chamex: ${e1.message}`);
  if (e2) throw new Error(`vd_pedidos_itens: ${e2.message}`);
  const papel = new Set((chamex ?? []).map((c) => String(c.codigo).trim()));
  const chave = (ped: unknown, total: unknown) => `${Number(ped)}|${Number(total).toFixed(2)}`;
  const cache = new Map((guardados ?? []).map((g) => [chave(g.pedido, g.total), [Number(g.padrao), Number(g.papel)] as [number, number]]));

  const novos: { pedido: number; total: number; data: string; padrao: number; papel: number }[] = [];
  let semItens = 0;
  const divisao = await emLotes(validos, 8, async (p): Promise<[number, number]> => {
    const total = Number(p.PED_TOTAL) || 0;
    const k = chave(p.PED_NUM, total);
    const ja = cache.get(k);
    if (ja) return ja;
    try {
      const itens = (await sig.consultar('vendas_pedidos_itens', { pedido: String(p.PED_NUM), qtde: '2000' })).filter((i) => i.PED_NUM == null || String(i.PED_NUM) === String(p.PED_NUM));
      if (!itens.length) throw new Error('sem itens');
      let S = 0,
        P = 0;
      for (const i of itens) {
        const v = Number(i.PED_TOTAL) || 0;
        if (papel.has(String(i.PRO_OUTRO ?? '').trim())) P += v;
        else S += v;
      }
      novos.push({ pedido: Number(p.PED_NUM), total: Number(total.toFixed(2)), data: dia, padrao: S, papel: P });
      return [S, P];
    } catch {
      semItens++;
      return [total, 0];
    }
  });
  if (novos.length) {
    const { error } = await sb.from('vd_pedidos_itens').upsert(novos, { onConflict: 'pedido,total' });
    if (error) throw new Error(`vd_pedidos_itens: ${error.message}`);
  }

  const porVendedora: PedidosHoje['porVendedora'] = {};
  validos.forEach((p, i) => {
    const n = String(p.VEN_NOME ?? 'SEM VENDEDORA').trim();
    const o = (porVendedora[n] ??= [0, 0, 0]);
    o[0] += divisao[i][0];
    o[1] += divisao[i][1];
    o[2]++;
  });
  return { dia, lidoEm: new Date().toISOString(), pedidos: validos.length, semItens, porVendedora };
}
