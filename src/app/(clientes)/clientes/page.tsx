import { redirect } from 'next/navigation';
import { ListaSolicitacoes } from '@/components/clientes/ListaSolicitacoes';
import { Topo } from '@/components/comum/Topo';
import { carregarBase, listarSolicitacoes } from '@/lib/clientes/banco';
import { perfilDe } from '@/lib/clientes/tipos';
import { usuarioClientes } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Cadastro de Clientes (11/12/2026): entrada do módulo, lista de solicitações. ?filtro= guarda o filtro por etapa. */
export default async function PaginaClientes({ searchParams }: { searchParams: Promise<{ filtro?: string; msg?: string }> }) {
  const usuario = await usuarioClientes();
  if (!usuario) redirect('/inicio');
  const { filtro, msg } = await searchParams;
  const base = await carregarBase();
  const lista = await listarSolicitacoes(base.pessoas);
  return (
    <>
      <Topo usuario={usuario} ativo="cliSolicitacoes" sistema="clientes" />
      <ListaSolicitacoes
        lista={lista}
        perfil={perfilDe(usuario.papel)}
        diasAlerta={base.diasAlerta}
        agora={Date.now()}
        filtroInicial={filtro ?? ''}
        mensagem={msg ? String(msg).slice(0, 200) : ''}
      />
    </>
  );
}
