import { redirect } from 'next/navigation';
import { InstalarRoboSig } from '@/components/clientes/InstalarRoboSig';
import { Topo } from '@/components/comum/Topo';
import { perfilDe } from '@/lib/clientes/tipos';
import { usuarioClientes } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Instalação e teste do robô do SIG no computador de quem cadastra (perfil Cadastro). Ver docs/clientes/ROBO_SIG.md. */
export default async function PaginaRoboSig() {
  const usuario = await usuarioClientes();
  if (!usuario) redirect('/inicio');
  if (perfilDe(usuario.papel) !== 'cadastro') redirect('/clientes');
  return (
    <>
      <Topo usuario={usuario} ativo="cliSolicitacoes" sistema="clientes" />
      <InstalarRoboSig />
    </>
  );
}
