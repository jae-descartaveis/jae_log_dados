import { redirect } from 'next/navigation';
import { Parametros } from '@/components/agendamento/Parametros';
import { Topo } from '@/components/comum/Topo';
import { CADASTROS_EXEMPLO, JANELA_EXEMPLO } from '@/lib/agendamento/exemplo';
import { usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Parâmetros do Agendamento: janela de recebimento e cadastros (só administrador do sistema). */
export default async function PaginaParametros() {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  if (usuario.papel !== 'admin') redirect('/agendamento');
  return (
    <>
      <Topo usuario={usuario} ativo="parametros" sistema="agendamento" />
      <Parametros janela={JANELA_EXEMPLO} cadastros={CADASTROS_EXEMPLO} />
    </>
  );
}
