import { redirect } from 'next/navigation';
import { GerarMovimentacao } from '@/components/agendamento/movimentacao/GerarMovimentacao';
import { Topo } from '@/components/comum/Topo';
import { INICIO_MOVIMENTACAO } from '@/lib/agendamento/regras';
import { podeAssinarMovimentacao } from '@/lib/agendamento/movimentacao';
import { usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Geração do relatório de movimentação com assinatura do fiscal. ?data=AAAA-MM-DD&chaves=c1,c2 (chaves das NF-e marcadas) */
export default async function PaginaGerarMovimentacao({ searchParams }: { searchParams: Promise<{ data?: string; chaves?: string }> }) {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  // Assinar o relatório: só administrador do Agendamento ou Operador + Fiscal (os outros só veem).
  if (!podeAssinarMovimentacao(usuario)) redirect('/agendamento/movimentacao');
  const { data, chaves } = await searchParams;
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data) || data < INICIO_MOVIMENTACAO) redirect('/agendamento/movimentacao');
  const lista = (chaves ?? '').split(',').filter((c) => /^\d{44}$/.test(c)).slice(0, 500);
  return (
    <>
      <Topo usuario={usuario} ativo="movimentacao" sistema="agendamento" />
      <GerarMovimentacao data={data} chaves={lista} usuarioNome={usuario.nome} usuarioEmail={usuario.email} podeEditar />
    </>
  );
}
