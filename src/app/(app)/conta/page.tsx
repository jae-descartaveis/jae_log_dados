import { redirect } from 'next/navigation';
import { Topo } from '@/components/Topo';
import { usuarioAtual } from '@/lib/supabase/servidor';
import { FormSenha } from './FormSenha';
import s from '../admin/usuarios/usuarios.module.css';

export const dynamic = 'force-dynamic';

const NOME_PAPEL = { admin: 'Administrador', operador: 'Operador', leitor: 'Leitor' } as const;

export default async function PaginaConta() {
  const usuario = await usuarioAtual();
  if (!usuario) redirect('/sem-acesso');
  return (
    <>
      <Topo usuario={usuario} ativo="conta" />
      <main className={s.pagina} style={{ maxWidth: 520 }}>
        <h1 className={s.titulo}>Minha conta</h1>
        <p className={s.sub}>
          {usuario.nome} · <span className="mono">{usuario.email}</span> · {NOME_PAPEL[usuario.papel]}
        </p>
        <FormSenha />
      </main>
    </>
  );
}
