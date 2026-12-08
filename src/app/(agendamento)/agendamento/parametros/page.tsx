import { redirect } from 'next/navigation';
import { Parametros } from '@/components/agendamento/Parametros';
import { Topo } from '@/components/comum/Topo';
import { carregarCadastros } from '@/lib/agendamento/banco';
import { supabaseServidor, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Parâmetros do Agendamento: janela de recebimento e cadastros (administrador e operador; desde 08/12/2026 o operador também). */
export default async function PaginaParametros() {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  if (usuario.papel === 'leitor') redirect('/agendamento');
  const { cadastros, janela, conferentes } = await carregarCadastros(await supabaseServidor());
  return (
    <>
      <Topo usuario={usuario} ativo="parametros" sistema="agendamento" />
      <Parametros janela={janela} cadastros={cadastros} conferentes={conferentes} />
    </>
  );
}
