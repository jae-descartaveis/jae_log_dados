import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { usuarioCompras } from '@/lib/supabase/servidor';
import s from '@/components/comum/pagina.module.css';

export const dynamic = 'force-dynamic';

/**
 * Início do Compras (04/12/2026): módulo criado e liberado por usuário; as telas entram conforme a estrutura
 * for definida (ver docs/compras/ESTRUTURA.md).
 */
export default async function PaginaCompras() {
  const usuario = await usuarioCompras();
  if (!usuario) redirect('/inicio');
  return (
    <>
      <Topo usuario={usuario} ativo="cpInicio" sistema="compras" />
      <main className={s.pagina}>
        <h1 className={s.titulo}>Compras</h1>
        <p className={s.sub}>Módulo em estruturação. As telas serão liberadas aqui conforme forem definidas.</p>
      </main>
    </>
  );
}
