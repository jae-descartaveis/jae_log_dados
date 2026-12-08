import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { MapaPallets } from '@/components/estoque/MapaPallets';
import { ehGalpao, GALPOES } from '@/lib/estoque/picking';
import { usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Mapa de pallets do Estoque (08/12/2026; saiu da espera no mesmo dia): picking nosso + pallets do WMS + saldo do SIG. ?galpao=85|101|661 abre no galpão. */
export default async function PaginaPallets({ searchParams }: { searchParams: Promise<{ galpao?: string }> }) {
  const usuario = await usuarioEstoque();
  if (!usuario) redirect('/inicio');
  const { galpao } = await searchParams;
  return (
    <>
      <Topo usuario={usuario} ativo="estPallets" sistema="estoque" />
      <MapaPallets galpaoInicial={ehGalpao(galpao) ? (Number(galpao) as (typeof GALPOES)[number]) : GALPOES[0]} />
    </>
  );
}
