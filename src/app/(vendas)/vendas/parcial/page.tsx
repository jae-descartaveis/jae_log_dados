import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import s from '@/components/comum/pagina.module.css';
import { ParcialVendas } from '@/components/vendas/ParcialVendas';
import { SemVisao } from '@/components/vendas/SemVisao';
import v from '@/components/vendas/vendas.module.css';
import { hojeSP } from '@/lib/compras/coleta';
import { supabaseAdmin, usuarioVendas } from '@/lib/supabase/servidor';
import { carregarBase, equipes, naVisao } from '@/lib/vendas/dados';
import { visaoDe } from '@/lib/vendas/visao';

export const dynamic = 'force-dynamic';

/**
 * Parcial do dia (11/12/2026): pedidos de hoje no SIG2000 contra a meta do dia (era o artefato "Parcial de Vendas
 * JAE"). O faturado e as metas vêm daqui (banco, recortado pela visão); os pedidos, da rota /api/vendas/pedidos.
 */
export default async function PaginaParcial() {
  const usuario = await usuarioVendas();
  if (!usuario) redirect('/inicio');
  const visao = visaoDe(usuario);
  if (!visao) return <SemVisao usuario={usuario} ativo="vdParcial" />;
  const hoje = hojeSP();
  const sb = supabaseAdmin();
  let erro = '';
  const [base, eq] = await Promise.all([carregarBase(sb, hoje.slice(0, 7), hoje, visao), equipes(sb)]).catch((e) => {
    erro = e instanceof Error ? e.message : String(e);
    return [null, null] as const;
  });
  // Equipes só da visão (para encaixar vendedoras que têm pedido hoje e ainda não têm faturado nem meta).
  const eqVisao = Object.fromEntries(
    Object.entries(eq ?? {})
      .filter(([n, t]) => naVisao({ n, s: t.s, g: t.g, acompanha: t.acompanha ?? undefined }, visao) && (visao.tipo !== 'gerencia' || t.g === visao.nome))
      .map(([n, t]) => [n, { s: t.s, g: t.g }]),
  );
  return (
    <>
      <Topo usuario={usuario} ativo="vdParcial" sistema="vendas" />
      {base ? (
        <ParcialVendas base={base} eq={eqVisao} />
      ) : (
        <main className={s.pagina}>
          <h1 className={s.titulo}>Parcial do dia</h1>
          <div className={v.erro}>Não foi possível montar a parcial: {erro}</div>
        </main>
      )}
    </>
  );
}
