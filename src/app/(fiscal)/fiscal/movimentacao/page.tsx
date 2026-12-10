import { redirect } from 'next/navigation';
import { Movimentacao } from '@/components/agendamento/movimentacao/Movimentacao';
import { Topo } from '@/components/comum/Topo';
import { hojeSP } from '@/lib/agendamento/regras';
import { ehFiscal, usuarioFiscal } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Relatório de movimentação no Fiscal (10/12/2026): notas do dia para marcar e gerar o relatório. ?data=AAAA-MM-DD */
export default async function PaginaMovimentacaoFiscal({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const usuario = await usuarioFiscal();
  if (!usuario) redirect('/inicio');
  const { data } = await searchParams;
  const hoje = hojeSP();
  return (
    <>
      <Topo usuario={usuario} ativo="fsMovimentacao" sistema="fiscal" />
      <Movimentacao dataInicial={data && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : hoje} hoje={hoje} podeAssinar={ehFiscal(usuario)} base="/fiscal/movimentacao" />
    </>
  );
}
