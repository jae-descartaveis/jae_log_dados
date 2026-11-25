import { redirect } from 'next/navigation';
import { Agenda } from '@/components/agendamento/Agenda';
import { Topo } from '@/components/comum/Topo';
import { agendamentosExemplo, CADASTROS_EXEMPLO } from '@/lib/agendamento/exemplo';
import { hojeSP } from '@/lib/agendamento/regras';
import { usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Agenda de recebimento (protótipo visual: dados fictícios, nada é gravado). */
export default async function PaginaAgendamento() {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  const hoje = hojeSP();
  return (
    <>
      <Topo usuario={usuario} ativo="agenda" sistema="agendamento" />
      <Agenda hoje={hoje} inicial={agendamentosExemplo(hoje)} cadastros={CADASTROS_EXEMPLO} podeEditar={usuario.papel !== 'leitor'} />
    </>
  );
}
