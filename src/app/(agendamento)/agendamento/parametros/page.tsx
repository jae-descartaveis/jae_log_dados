import { redirect } from 'next/navigation';
import { Parametros } from '@/components/agendamento/Parametros';
import { Topo } from '@/components/comum/Topo';
import { carregarAgendamento } from '@/lib/agendamento/banco';
import { supabaseServidor, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Parâmetros do Agendamento: janela de recebimento e cadastros (só administrador do sistema). */
export default async function PaginaParametros() {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  if (usuario.papel !== 'admin') redirect('/agendamento');
  const { cadastros, janela, conferentes } = await carregarAgendamento(await supabaseServidor());
  return (
    <>
      <Topo usuario={usuario} ativo="parametros" sistema="agendamento" />
      <Parametros janela={janela} cadastros={cadastros} conferentes={conferentes} />
    </>
  );
}
