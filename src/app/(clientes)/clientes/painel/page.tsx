import { redirect } from 'next/navigation';
import { PainelClientes } from '@/components/clientes/PainelClientes';
import { Topo } from '@/components/comum/Topo';
import { carregarBase, listarSolicitacoes } from '@/lib/clientes/banco';
import { perfilDe } from '@/lib/clientes/tipos';
import { usuarioClientes } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Painel: cadastro e consulta (o vendedor acompanha pela lista). */
export default async function PaginaPainelClientes() {
  const usuario = await usuarioClientes();
  if (!usuario) redirect('/inicio');
  if (perfilDe(usuario.papel) === 'vendedor') redirect('/clientes');
  const base = await carregarBase();
  const lista = await listarSolicitacoes(base.pessoas);
  return (
    <>
      <Topo usuario={usuario} ativo="cliPainel" sistema="clientes" />
      <PainelClientes lista={lista} diasAlerta={base.diasAlerta} agora={Date.now()} />
    </>
  );
}
