import { Ticket } from '@carbon/icons-react';
import { redirect } from 'next/navigation';
import { Topo } from '@/components/Topo';
import { usuarioAtual } from '@/lib/supabase/servidor';
import s from '../admin/usuarios/usuarios.module.css';

export const dynamic = 'force-dynamic';

/** Menu "Vales": reservado. O usuário vai explicar o conteúdo (ver O_QUE_TEMOS_PARA_HOJE). */
export default async function PaginaVales() {
  const usuario = await usuarioAtual();
  if (!usuario) redirect('/sem-acesso');
  return (
    <>
      <Topo usuario={usuario} ativo="vales" />
      <main className={s.pagina}>
        <h1 className={s.titulo} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Ticket size={20} /> Vales
        </h1>
        <p className={s.sub}>Em construção.</p>
      </main>
    </>
  );
}
