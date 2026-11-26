import { redirect } from 'next/navigation';
import { AoVivo } from '@/components/agendamento/AoVivo';
import { Topo } from '@/components/comum/Topo';
import { usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Ao vivo do Agendamento: cargas de hoje por etapa (aguardando, no pátio, descarregando, contagem, finalizada). */
export default async function PaginaAoVivo() {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  return (
    <>
      <Topo usuario={usuario} ativo="agAoVivo" sistema="agendamento" />
      <AoVivo />
    </>
  );
}
