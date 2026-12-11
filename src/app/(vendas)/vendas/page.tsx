import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import s from '@/components/comum/pagina.module.css';
import { PainelVendas } from '@/components/vendas/PainelVendas';
import { SemVisao } from '@/components/vendas/SemVisao';
import v from '@/components/vendas/vendas.module.css';
import { hojeSP } from '@/lib/compras/coleta';
import { supabaseAdmin, usuarioVendas } from '@/lib/supabase/servidor';
import { carregarBase } from '@/lib/vendas/dados';
import { descreverVisao, visaoDe } from '@/lib/vendas/visao';

export const dynamic = 'force-dynamic';

/**
 * Painel de Vendas (11/12/2026): mês faturado contra a meta, markup, clientes e carteira (era o artefato "Vendas · Jae
 * Descartáveis"). A base sai do banco já recortada pela visão de quem abre (gerente: a gerência; supervisora: a
 * supervisão; administrador e "todas as telas": tudo). Regras em docs/vendas/REGRAS.md.
 */
export default async function PaginaVendas({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const usuario = await usuarioVendas();
  if (!usuario) redirect('/inicio');
  const visao = visaoDe(usuario);
  if (!visao) return <SemVisao usuario={usuario} ativo="vdPainel" />;
  const hoje = hojeSP();
  const sb = supabaseAdmin();
  const { data: ms } = await sb.rpc('vd_meses');
  const meses = ((ms ?? []) as string[]).filter(Boolean);
  const { mes: pedido } = await searchParams;
  const mes = pedido && /^\d{4}-(0[1-9]|1[0-2])$/.test(pedido) && pedido <= hoje.slice(0, 7) ? pedido : hoje.slice(0, 7);
  let erro = '';
  const base = await carregarBase(sb, mes, hoje, visao).catch((e) => {
    erro = e instanceof Error ? e.message : String(e);
    return null;
  });
  return (
    <>
      <Topo usuario={usuario} ativo="vdPainel" sistema="vendas" />
      {base ? (
        <PainelVendas base={base} meses={meses} />
      ) : (
        <main className={s.pagina}>
          <h1 className={s.titulo}>Painel de Vendas</h1>
          <div className={v.erro}>Não foi possível montar o painel: {erro}</div>
          <p className={s.sub}>Visão: {descreverVisao(visao)}.</p>
        </main>
      )}
    </>
  );
}
