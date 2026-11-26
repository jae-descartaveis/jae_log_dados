import { redirect } from 'next/navigation';
import { PainelAgendamento } from '@/components/agendamento/PainelAgendamento';
import { Topo } from '@/components/comum/Topo';
import { usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Dashboard do Agendamento: pedidos (notas) por dia e tempos de operação dos recebimentos. */
export default async function PaginaDashboardAgendamento() {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  return (
    <>
      <Topo usuario={usuario} ativo="agDashboard" sistema="agendamento" />
      <PainelAgendamento />
    </>
  );
}
