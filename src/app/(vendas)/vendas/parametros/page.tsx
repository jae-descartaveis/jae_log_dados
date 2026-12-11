import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { ParametrosVendas, type Coleta } from '@/components/vendas/ParametrosVendas';
import { hojeSP } from '@/lib/compras/coleta';
import { supabaseAdmin, usuarioVendas } from '@/lib/supabase/servidor';
import { metasDoMes } from '@/lib/vendas/dados';
import { somarMeses } from '@/lib/vendas/regras';

export const dynamic = 'force-dynamic';

/** Parâmetros do Vendas (11/12/2026): metas (operador e administrador), dias úteis, equipes e Chamex (administrador). */
export default async function PaginaParametros({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const usuario = await usuarioVendas();
  if (!usuario) redirect('/inicio');
  const admin = usuario.papel === 'admin' || usuario.administrador;
  if (!admin && usuario.papel !== 'operador') redirect('/vendas');
  const hoje = hojeSP();
  const atual = hoje.slice(0, 7);
  const meses = [somarMeses(atual, 1), atual, somarMeses(atual, -1), somarMeses(atual, -2)];
  const { mes: pedido } = await searchParams;
  const mes = pedido && meses.includes(pedido) ? pedido : atual;
  const sb = supabaseAdmin();
  const fim = somarMeses(mes, 1);
  const [eq, ch, metas, dias, col] = await Promise.all([
    sb.from('vd_equipes').select('vendedora, supervisao, gerencia, acompanha_gerencia').order('gerencia').order('supervisao').order('vendedora'),
    sb.from('vd_chamex').select('codigo').order('codigo'),
    metasDoMes(sb, mes),
    sb.from('vd_calendario').select('data, util').gte('data', `${mes}-01`).lt('data', `${fim}-01`).order('data'),
    sb.from('vd_coletas').select('inicio, fim, ok, origem, erro, resumo').order('inicio', { ascending: false }).limit(10),
  ]);
  return (
    <>
      <Topo usuario={usuario} ativo="vdParametros" sistema="vendas" />
      <ParametrosVendas
        mes={mes}
        meses={meses}
        admin={admin}
        equipes={(eq.data ?? []).map((e) => ({ vendedora: e.vendedora, supervisao: e.supervisao, gerencia: e.gerencia, acompanha: e.acompanha_gerencia }))}
        chamex={(ch.data ?? []).map((c) => c.codigo as string)}
        metas={metas}
        dias={(dias.data ?? []).map((x) => [x.data as string, !!x.util] as [string, boolean])}
        coletas={(col.data ?? []) as Coleta[]}
      />
    </>
  );
}
