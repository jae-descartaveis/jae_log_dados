import { redirect } from 'next/navigation';
import { Devolucoes, type DevolucaoNova } from '@/components/agendamento/devolucoes/Devolucoes';
import { Topo } from '@/components/comum/Topo';
import { podeAnalisarDevolucao } from '@/lib/agendamento/devolucoes';
import { itensParaDevolver, notaDevolucao } from '@/lib/agendamento/devolucoesBanco';
import { hojeSP } from '@/lib/agendamento/regras';
import { supabaseServidor, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * Devoluções de item (04/12/2026). Vindo do Recebimento (?chave=<NF-e>&itens=1,3&agendamento=<id>), abre o
 * pop-up com os itens escolhidos já preenchidos.
 */
export default async function PaginaDevolucoes({ searchParams }: { searchParams: Promise<{ chave?: string; itens?: string; agendamento?: string }> }) {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  // Só operador e administrador acessam as Devoluções (04/12/2026).
  if (usuario.papel === 'leitor') redirect('/agendamento');
  const podeEditar = true;
  const { chave, itens, agendamento } = await searchParams;
  let nova: DevolucaoNova | null = null;
  let erroNova = '';
  if (podeEditar && chave) {
    const nota = await notaDevolucao(await supabaseServidor(), chave).catch(() => null);
    const nItens = (itens ?? '')
      .split(',')
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0);
    const escolhidos = nota ? itensParaDevolver(nota, nItens) : [];
    if (!nota || !escolhidos.length) erroNova = 'Não foi possível abrir a devolução: NF-e ou itens não encontrados. Volte ao Recebimento e escolha os itens de novo.';
    else
      nova = {
        chave: nota.chave,
        nf: nota.numero,
        fornecedor: nota.emitenteNome ?? nota.emitenteFantasia ?? '',
        agendamentoId: agendamento && /^\d+$/.test(agendamento) ? Number(agendamento) : null,
        itens: escolhidos,
      };
  }
  return (
    <>
      <Topo usuario={usuario} ativo="devolucoes" sistema="agendamento" />
      <Devolucoes hoje={hojeSP()} podeEditar={podeEditar} podeAnalisar={podeAnalisarDevolucao(usuario)} nova={nova} erroNova={erroNova} usuarioId={usuario.id} admin={usuario.papel === 'admin'} />
    </>
  );
}
