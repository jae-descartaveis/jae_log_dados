import { redirect } from 'next/navigation';
import { ListaSolicitacoes } from '@/components/clientes/ListaSolicitacoes';
import { Topo } from '@/components/comum/Topo';
import { conferirNoSig } from '@/lib/clientes/baixaSig';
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
  let lista = await listarSolicitacoes(base.pessoas);
  // Cadastro e consulta: as aprovadas que já entraram no SIG passam sozinhas para "Cadastrada no SIG" (0059).
  if (perfilDe(usuario.papel) !== 'vendedor') {
    const r = await conferirNoSig(lista);
    if ([...r.values()].some((x) => x.marcada)) lista = await listarSolicitacoes(base.pessoas);
  }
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
