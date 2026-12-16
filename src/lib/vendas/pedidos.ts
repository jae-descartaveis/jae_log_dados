import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { emLotes, sessaoSig, type LinhaSig } from '@/lib/comum/sig2000';
import { hojeSP, somarDiasIso } from '@/lib/compras/coleta';

/**
 * Parcial de Vendas: o dia de hoje, lido ao vivo no SIG2000. Desde 16/12/2026 segue o Gerencial do SIG (menu 516),
 * colunas "pedidos a faturar" + "faturados":
 *  - Faturados = notas emitidas hoje (gerencial de vendas, a mesma fonte do faturado do Painel), por vendedora,
 *    separadas em Papel e Padrão pelos itens.
 *  - Pedidos a faturar = pedidos de venda com emissão hoje ainda sem nota. Ficam fora: faturados e faturados parciais
 *    (PED_OK 5, 6: já estão nas notas), no crédito (99, ainda sem liberação; conferido contra o menu 516 em 16/12),
 *    reprovados (7, 8, 9), bonificação (PED_TIPO B), transferências (vendedora com TRANSFER no nome), pedidos para a
 *    própria JAE e pedidos feitos em dias anteriores: o SIG regrava a emissão para hoje quando o pedido é mexido, então
 *    pedido com número até o último pedido do dia anterior não conta como pedido de hoje.
 *  - Papel e Padrão vêm dos itens de cada pedido (código Chamex = Papel); se os itens não vêm, o pedido inteiro vai
 *    para Padrão (e a tela mostra quantos foram assim).
 * Os itens de cada pedido ficam guardados no banco (vd_pedidos_itens, chave pedido + total) e servem a todos os
 * usuários: uma atualização só lê os itens dos pedidos novos ou alterados.
 */

export interface PedidosHoje {
  dia: string;
  lidoEm: string;
  /** Pedidos a faturar e notas de hoje (contagem). */
  pedidos: number;
  notas: number;
  semItens: number;
  /** Pedidos com emissão hoje no SIG mas feitos em dias anteriores (fora da conta). */
  antigos: number;
  /** Pedidos a faturar, por vendedora (nome do SIG): [Padrão, Papel, nº de pedidos]. */
  porVendedora: Record<string, [number, number, number]>;
  /** Faturados (notas de hoje), por vendedora: [Padrão, Papel, nº de notas]. */
  faturados: Record<string, [number, number, number]>;
}

const EXCLUIDOS_OK = new Set([5, 6, 7, 8, 9, 99]);

/** Maior número de pedido do último dia com pedidos antes de hoje (até 10 dias para trás). */
async function corteDeOntem(sig: Awaited<ReturnType<typeof sessaoSig>>, dia: string) {
  for (let i = 1; i <= 10; i++) {
    const d = somarDiasIso(dia, -i).split('-').reverse().join('-');
    let max = 0;
    for (let p = 1; p <= 10; p++) {
      const r = await sig.pagina('vendas_pedidos_consulta', { dataInicio: d, dataFim: d, qtde: '2000', pagina: String(p) });
      for (const l of r.linhas) max = Math.max(max, Number(l.PED_NUM) || 0);
      if (r.brutas < 2000) break;
    }
    if (max) return max;
  }
  return 0;
}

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
  const corte = await corteDeOntem(sig, dia);
  const antigos = cab.filter((p) => (Number(p.PED_NUM) || 0) <= corte).length;
  const validos = cab.filter(
    (p) =>
      (Number(p.PED_NUM) || 0) > corte &&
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
  return { dia, lidoEm: new Date().toISOString(), pedidos: validos.length, notas: notas.size, semItens, antigos, porVendedora, faturados };
}
