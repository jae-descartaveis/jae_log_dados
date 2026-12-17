import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { supabaseAdmin, usuarioPortal, type Papel } from '@/lib/supabase/servidor';
import { lerSetor } from '@/lib/comum/setores';
import { opcoesVisaoVendas } from '@/lib/vendas/visao';
import { GestaoUsuarios, type LinhaUsuario } from './GestaoUsuarios';
import s from '@/components/comum/pagina.module.css';

export const dynamic = 'force-dynamic';

/** Usuários fica fora dos sistemas: só administradores (perfis.administrador) entram. */
export default async function PaginaUsuarios() {
  const usuario = await usuarioPortal();
  if (!usuario) redirect('/sem-acesso');
  if (!usuario.administrador) redirect('/inicio');

  // Só depois de confirmar que é admin usamos a chave secreta.
  const adm = supabaseAdmin();
  const [{ data: lista, error }, { data: perfis }, opcoesVisao] = await Promise.all([
    adm.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    // * em vez da lista de colunas: funciona com ou sem as migrações 0033 (fiscal_agendamento) e 0034 (papel_compras).
    adm.from('perfis').select('*'),
    // Gerências e supervisões da tabela de equipes do Vendas (vazia ou sem a migração 0057: só "Todas as telas").
    opcoesVisaoVendas(adm),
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
        monitoramento: p && p.acesso_monitoramento ? (p.papel as Papel) : null,
        agendamento: p?.papel_agendamento === 'operador' && p?.fiscal_agendamento === true ? ('fiscal' as const) : ((p?.papel_agendamento as Papel | null | undefined) ?? null),
        compras: (p?.papel_compras as Papel | null | undefined) ?? null,
        estoque: (p?.papel_estoque as Papel | null | undefined) ?? null,
        fiscal: (p?.papel_fiscal as Papel | null | undefined) ?? null,
        clientes: (p?.papel_clientes as Papel | null | undefined) ?? null,
        vendas: (p?.papel_vendas as Papel | null | undefined) ?? null,
        bi: (p?.papel_bi as Papel | null | undefined) ?? null,
        visaoVendas: (p?.vendas_visao as string | null | undefined) ?? null,
        setor: lerSetor(p?.setor),
        administrador: p?.administrador === true,
        ativo: p ? (p.ativo as boolean) : null,
        ultimoAcesso: u.last_sign_in_at ?? null,
        criadoEm: u.created_at,
      };
    })
    .sort((a, b) => (a.nome ?? a.email).localeCompare(b.nome ?? b.email, 'pt-BR'));

  return (
    <>
      <Topo usuario={usuario} ativo="usuarios" sistema="portal" />
      <main className={s.pagina} style={{ maxWidth: 'none' }}>
        <h1 className={s.titulo}>Usuários</h1>
        <p className={s.sub}>
          Quem acessa cada sistema e com qual papel. <strong>Leitor</strong> consulta; <strong>Operador</strong> também lança e importa dados; <strong>Operador + Fiscal</strong> (Agendamento) também assina o Relatório de movimentação; no <strong>Cadastro de Clientes</strong> os papéis são Cadastro (administrador), Vendedor (operador) e Consulta (leitor); no <strong>Vendas</strong> a coluna Visão Vendas define a tela de cada pessoa (gerência, supervisão ou todas); o <strong>BI Vendas</strong> é só consulta e mostra as vendas da empresa inteira;{' '}
          <strong>Administrador</strong> também gerencia os cadastros do sistema. <strong>Administrador de usuários</strong> acessa esta tela.
        </p>
        <GestaoUsuarios usuarios={linhas} meuId={usuario.id} opcoesVisao={opcoesVisao} />
      </main>
    </>
  );
}
