import { redirect } from 'next/navigation';
import { HistoricoMovimentacao } from '@/components/agendamento/movimentacao/HistoricoMovimentacao';
import { Topo } from '@/components/comum/Topo';
import { hojeSP } from '@/lib/agendamento/regras';
import { ehFiscal, usuarioFiscal } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Histórico dos relatórios de movimentação no Fiscal (10/12/2026), com os dias aguardando relatório. */
export default async function PaginaHistoricoMovimentacaoFiscal() {
  const usuario = await usuarioFiscal();
  if (!usuario) redirect('/inicio');
  return (
    <>
      <Topo usuario={usuario} ativo="fsMovimentacao" sistema="fiscal" />
      <HistoricoMovimentacao hoje={hojeSP()} podeEditar={ehFiscal(usuario)} base="/fiscal/movimentacao" />
    </>
  );
}
