import { redirect } from 'next/navigation';
import { Agenda } from '@/components/agendamento/Agenda';
import { Topo } from '@/components/comum/Topo';
import { usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Agenda: agendamentos do banco (carregados no layout do Agendamento). */
export default async function PaginaAgendamento() {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  return (
    <>
      <Topo usuario={usuario} ativo="agenda" sistema="agendamento" />
      <Agenda podeEditar={usuario.papel !== 'leitor'} />
    </>
  );
}
