import { redirect } from 'next/navigation';
import { Movimentacao } from '@/components/agendamento/movimentacao/Movimentacao';
import { Topo } from '@/components/comum/Topo';
import { hojeSP } from '@/lib/agendamento/regras';
import { podeAssinarMovimentacao } from '@/lib/agendamento/movimentacao';
import { usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Relatório de movimentação (03/12/2026): notas do dia para o fiscal marcar e gerar o relatório. ?data=AAAA-MM-DD */
export default async function PaginaMovimentacao({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  const { data } = await searchParams;
  return (
    <>
      <Topo usuario={usuario} ativo="movimentacao" sistema="agendamento" />
      <Movimentacao dataInicial={data && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : hojeSP()} podeAssinar={podeAssinarMovimentacao(usuario)} />
    </>
  );
}
