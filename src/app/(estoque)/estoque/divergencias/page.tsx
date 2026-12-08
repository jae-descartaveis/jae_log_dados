import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { Divergencias } from '@/components/estoque/Divergencias';
import { ehGalpao, GALPOES } from '@/lib/estoque/picking';
import { usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Divergências do Estoque (08/12/2026): Picking (planilha) × WMS. Os três galpões juntos; ?galpao=85|101|661 abre filtrado. */
export default async function PaginaDivergencias({ searchParams }: { searchParams: Promise<{ galpao?: string }> }) {
  const usuario = await usuarioEstoque();
  if (!usuario) redirect('/inicio');
  const { galpao } = await searchParams;
  return (
    <>
      <Topo usuario={usuario} ativo="estDivergencias" sistema="estoque" />
      <Divergencias galpaoInicial={ehGalpao(galpao) ? (Number(galpao) as (typeof GALPOES)[number]) : null} podeEditar={usuario.papel !== 'leitor'} />
    </>
  );
}
