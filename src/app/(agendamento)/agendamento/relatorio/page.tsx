import { redirect } from 'next/navigation';
import { RelatorioDiario } from '@/components/agendamento/RelatorioDiario';
import { Topo } from '@/components/comum/Topo';
import { agendamentosExemplo } from '@/lib/agendamento/exemplo';
import { hojeSP } from '@/lib/agendamento/regras';
import { usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Agendamento diário para imprimir (substitui o botão Imprimir do sistema atual). ?data=AAAA-MM-DD */
export default async function PaginaRelatorioDiario({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  const hoje = hojeSP();
  const { data: param } = await searchParams;
  const data = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : hoje;
  return (
    <>
      <Topo usuario={usuario} ativo="relatorio" sistema="agendamento" />
      <RelatorioDiario data={data} agendamentos={agendamentosExemplo(hoje)} />
    </>
  );
}
