import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { PedidosVenda } from '@/components/estoque/PedidosVenda';
import { hojeSP } from '@/lib/agendamento/regras';
import { usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Pedido de venda do Estoque (15/12/2026): pedidos em separação no WMS, ao vivo. ?dia=AAAA-MM-DD (emissão) */
export default async function PaginaPedidosVenda({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const usuario = await usuarioEstoque();
  if (!usuario) redirect('/inicio');
  const { dia } = await searchParams;
  const hoje = hojeSP();
  return (
    <>
      <Topo usuario={usuario} ativo="estPedidos" sistema="estoque" />
      <PedidosVenda hoje={hoje} diaInicial={dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) && dia <= hoje ? dia : hoje} podeEditar={usuario.papel !== 'leitor'} />
    </>
  );
}
