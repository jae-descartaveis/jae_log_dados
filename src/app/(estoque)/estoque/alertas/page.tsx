import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { Alertas } from '@/components/estoque/Alertas';
import { usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Alerta de saldo do Estoque (09/12/2026): reposição do picking (75% / 50%) e dias de estoque do aéreo. */
export default async function PaginaAlertas() {
  const usuario = await usuarioEstoque();
  if (!usuario) redirect('/inicio');
  return (
    <>
      <Topo usuario={usuario} ativo="estAlertas" sistema="estoque" />
      <Alertas podeEditar={usuario.papel !== 'leitor'} />
    </>
  );
}
