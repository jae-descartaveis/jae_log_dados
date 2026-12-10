import { redirect } from 'next/navigation';
import { HistoricoMovimentacao } from '@/components/agendamento/movimentacao/HistoricoMovimentacao';
import { Topo } from '@/components/comum/Topo';
import { hojeSP } from '@/lib/agendamento/regras';
import { usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * Relatório de movimentação no Agendamento (10/12/2026): só o histórico, para consulta, com os dias até ontem que
 * aguardam relatório. Marcar, gerar e assinar ficam no Fiscal (/fiscal/movimentacao).
 */
export default async function PaginaMovimentacao() {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  return (
    <>
      <Topo usuario={usuario} ativo="movimentacao" sistema="agendamento" />
      <HistoricoMovimentacao hoje={hojeSP()} podeEditar={false} base={null} />
    </>
  );
}
