import { Topo } from '@/components/comum/Topo';
import s from '@/components/comum/pagina.module.css';
import type { Usuario } from '@/lib/supabase/servidor';

/** Tela de quem tem acesso ao Vendas mas ainda não tem visão definida (gerência, supervisão ou todas). */
export function SemVisao({ usuario, ativo }: { usuario: Usuario; ativo: 'vdPainel' | 'vdParcial' }) {
  return (
    <>
      <Topo usuario={usuario} ativo={ativo} sistema="vendas" />
      <main className={s.pagina}>
        <h1 className={s.titulo}>Vendas</h1>
        <p className={s.sub}>
          Sua visão no Vendas ainda não foi definida (qual gerência ou supervisão você acompanha). Peça ao administrador para escolher em Usuários, coluna
          Visão Vendas.
        </p>
      </main>
    </>
  );
}
