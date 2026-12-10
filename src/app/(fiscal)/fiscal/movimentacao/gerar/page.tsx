import { redirect } from 'next/navigation';
import { GerarMovimentacao } from '@/components/agendamento/movimentacao/GerarMovimentacao';
import { Topo } from '@/components/comum/Topo';
import { INICIO_MOVIMENTACAO } from '@/lib/agendamento/regras';
import { ehFiscal, usuarioFiscal } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Geração do relatório de movimentação com assinatura do fiscal (10/12/2026). ?data=AAAA-MM-DD&chaves=c1,c2 (NF-e marcadas) */
export default async function PaginaGerarMovimentacaoFiscal({ searchParams }: { searchParams: Promise<{ data?: string; chaves?: string }> }) {
  const usuario = await usuarioFiscal();
  if (!usuario) redirect('/inicio');
  // Assinar: só operador e administrador do Fiscal (leitor só vê).
  if (!ehFiscal(usuario)) redirect('/fiscal/movimentacao');
  const { data, chaves } = await searchParams;
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data) || data < INICIO_MOVIMENTACAO) redirect('/fiscal/movimentacao');
  const lista = (chaves ?? '').split(',').filter((c) => /^\d{44}$/.test(c)).slice(0, 500);
  return (
    <>
      <Topo usuario={usuario} ativo="fsMovimentacao" sistema="fiscal" />
      <GerarMovimentacao data={data} chaves={lista} usuarioNome={usuario.nome} usuarioEmail={usuario.email} podeEditar base="/fiscal/movimentacao" />
    </>
  );
}
