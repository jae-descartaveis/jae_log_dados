import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { usuarioPortal } from '@/lib/supabase/servidor';
import { FormSenha } from './FormSenha';
import s from '@/components/comum/pagina.module.css';

export const dynamic = 'force-dynamic';

const NOME_PAPEL = { admin: 'Administrador', operador: 'Operador', leitor: 'Leitor' } as const;

export default async function PaginaConta() {
  const usuario = await usuarioPortal();
  if (!usuario) redirect('/sem-acesso');
  const acessos = [
    usuario.papeis.monitoramento && `Monitoramento: ${NOME_PAPEL[usuario.papeis.monitoramento]}`,
    usuario.papeis.agendamento && `Agendamento: ${NOME_PAPEL[usuario.papeis.agendamento]}`,
    usuario.papeis.compras && `Compras: ${NOME_PAPEL[usuario.papeis.compras]}`,
    usuario.papeis.estoque && `Estoque: ${NOME_PAPEL[usuario.papeis.estoque]}`,
    usuario.administrador && 'Administrador de usuários',
  ].filter(Boolean);
  return (
    <>
      <Topo usuario={usuario} ativo="conta" sistema="portal" />
      <main className={s.pagina} style={{ maxWidth: 520 }}>
        <h1 className={s.titulo}>Minha conta</h1>
        <p className={s.sub}>
          {usuario.nome} · <span className="mono">{usuario.email}</span>
          <br />
          {acessos.length ? acessos.join(' · ') : 'Nenhum sistema liberado'}
        </p>
        <FormSenha />
      </main>
    </>
  );
}
