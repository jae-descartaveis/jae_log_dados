import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { Aereo } from '@/components/estoque/Aereo';
import { ehGalpao, type Galpao } from '@/lib/estoque/picking';
import { usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Aéreo do Estoque (09/12/2026): pulmão do WMS por galpão. ?galpao=85|101|661 abre na aba do galpão. */
export default async function PaginaAereo({ searchParams }: { searchParams: Promise<{ galpao?: string }> }) {
  const usuario = await usuarioEstoque();
  if (!usuario) redirect('/inicio');
  const { galpao } = await searchParams;
  return (
    <>
      <Topo usuario={usuario} ativo="estAereo" sistema="estoque" />
      <Aereo galpaoInicial={ehGalpao(galpao) ? (Number(galpao) as Galpao) : null} />
    </>
  );
}
