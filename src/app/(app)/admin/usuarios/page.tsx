import { redirect } from 'next/navigation';
import { Topo } from '@/components/Topo';
import { supabaseAdmin, usuarioAtual, type Papel } from '@/lib/supabase/servidor';
import { GestaoUsuarios, type LinhaUsuario } from './GestaoUsuarios';
import s from './usuarios.module.css';

export const dynamic = 'force-dynamic';

export default async function PaginaUsuarios() {
  const usuario = await usuarioAtual();
  if (!usuario) redirect('/sem-acesso');
  if (usuario.papel !== 'admin') redirect('/dashboard');

  // Só depois de confirmar que é admin usamos a chave secreta.
  const adm = supabaseAdmin();
  const [{ data: lista, error }, { data: perfis }] = await Promise.all([
    adm.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    adm.from('perfis').select('id, nome, papel, ativo'),
  ]);
  if (error) throw new Error(error.message);
  const porId = new Map((perfis ?? []).map((p) => [p.id as string, p]));

  const linhas: LinhaUsuario[] = lista.users
    .map((u) => {
      const p = porId.get(u.id);
      return {
        id: u.id,
        email: u.email ?? '',
        nome: (p?.nome as string | undefined) ?? (u.user_metadata?.nome as string | undefined) ?? null,
        papel: (p?.papel as Papel | undefined) ?? null,
        ativo: p ? (p.ativo as boolean) : null,
        ultimoAcesso: u.last_sign_in_at ?? null,
        criadoEm: u.created_at,
      };
    })
    .sort((a, b) => (a.nome ?? a.email).localeCompare(b.nome ?? b.email, 'pt-BR'));

  return (
    <>
      <Topo usuario={usuario} ativo="usuarios" />
      <main className={s.pagina}>
        <h1 className={s.titulo}>Usuários</h1>
        <p className={s.sub}>
          Quem acessa o sistema e com qual papel. <strong>Leitor</strong> vê dashboards e relatórios; <strong>Operador</strong> também importa planilhas;{' '}
          <strong>Administrador</strong> também gerencia usuários e cadastros.
        </p>
        <GestaoUsuarios usuarios={linhas} meuId={usuario.id} />
      </main>
    </>
  );
}
