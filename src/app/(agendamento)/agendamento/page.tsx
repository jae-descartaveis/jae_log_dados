import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { usuarioAgendamento } from '@/lib/supabase/servidor';
import s from '@/components/comum/pagina.module.css';

export const dynamic = 'force-dynamic';

/** Sistema de Agendamento: em construção (primeira versão só local, fora da Vercel). */
export default async function PaginaAgendamento() {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  return (
    <>
      <Topo usuario={usuario} ativo="agendamento" sistema="agendamento" />
      <main className={s.pagina}>
        <h1 className={s.titulo}>Agendamento</h1>
        <p className={s.sub}>Sistema em construção. As telas de agendamento entram aqui.</p>
      </main>
    </>
  );
}
