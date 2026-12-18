import { redirect } from 'next/navigation';
import { ParametrosClientes } from '@/components/clientes/ParametrosClientes';
import { Topo } from '@/components/comum/Topo';
import { carregarBase } from '@/lib/clientes/banco';
import { usuarioClientes } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Parâmetros: só o perfil Cadastro (papel admin no sistema). */
export default async function PaginaParametrosClientes() {
  const usuario = await usuarioClientes();
  if (!usuario) redirect('/inicio');
  if (usuario.papel !== 'admin') redirect('/clientes');
  const base = await carregarBase();
  return (
    <>
      <Topo usuario={usuario} ativo="cliParametros" sistema="clientes" />
      <ParametrosClientes documentos={base.documentos} diasAlerta={base.diasAlerta} emailsCadastro={base.emailsCadastro} camposObrigatorios={base.camposObrigatorios} />
    </>
  );
}
