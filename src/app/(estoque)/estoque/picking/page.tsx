import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { Picking } from '@/components/estoque/Picking';
import { ehGalpao, GALPOES } from '@/lib/estoque/picking';
import { usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Picking do Estoque (07/12/2026): endereçamento dos galpões. ?galpao=85|101|661 abre na aba do galpão; sem ele, abre na aba Galpões (desenho dos três). */
export default async function PaginaPicking({ searchParams }: { searchParams: Promise<{ galpao?: string }> }) {
  const usuario = await usuarioEstoque();
  if (!usuario) redirect('/inicio');
  const { galpao } = await searchParams;
  return (
    <>
      <Topo usuario={usuario} ativo="estPicking" sistema="estoque" />
      <Picking galpaoInicial={ehGalpao(galpao) ? (Number(galpao) as (typeof GALPOES)[number]) : null} podeEditar={usuario.papel !== 'leitor'} />
    </>
  );
}
