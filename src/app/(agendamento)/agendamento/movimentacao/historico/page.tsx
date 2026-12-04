import { redirect } from 'next/navigation';
import { HistoricoMovimentacao } from '@/components/agendamento/movimentacao/HistoricoMovimentacao';
import { Topo } from '@/components/comum/Topo';
import { hojeSP } from '@/lib/agendamento/regras';
import { podeAssinarMovimentacao } from '@/lib/agendamento/movimentacao';
import { usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Histórico dos relatórios de movimentação assinados (filtro de data inicial e final). */
export default async function PaginaHistoricoMovimentacao() {
  const usuario = await usuarioAgendamento();
  if (!usuario) redirect('/inicio');
  return (
    <>
      <Topo usuario={usuario} ativo="movimentacao" sistema="agendamento" />
      <HistoricoMovimentacao hoje={hojeSP()} podeEditar={podeAssinarMovimentacao(usuario)} />
    </>
  );
}
