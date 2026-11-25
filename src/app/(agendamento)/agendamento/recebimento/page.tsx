import { redirect } from 'next/navigation';
import { Recebimento } from '@/components/agendamento/Recebimento';
import { Topo } from '@/components/comum/Topo';
import { usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Recebimento: ?agendamento=<id> abre já preenchido com a linha marcada na Agenda. */
export default async function PaginaRecebimento({ searchParams }: { searchParams: Promise<{ agendamento?: string }> }) {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  const { agendamento } = await searchParams;
  const id = agendamento && /^\d+$/.test(agendamento) ? Number(agendamento) : null;
  return (
    <>
      <Topo usuario={usuario} ativo="recebimento" sistema="agendamento" />
      <Recebimento agendamentoId={id} podeEditar={usuario.papel !== 'leitor'} />
    </>
  );
}
