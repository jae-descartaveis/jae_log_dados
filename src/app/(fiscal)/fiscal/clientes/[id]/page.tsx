import { notFound, redirect } from 'next/navigation';
import { FichaFiscal } from '@/components/clientes/FiscalClientes';
import { Topo } from '@/components/comum/Topo';
import { solicitacoesDoFiscal } from '@/lib/clientes/fiscal';
import { ehFiscal, usuarioFiscal } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Ficha de uma solicitação no Fiscal (o sino leva para cá): dados para responder Pessoa e Tipo de contribuinte. */
export default async function PaginaClienteFiscal({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await usuarioFiscal();
  if (!usuario) redirect('/inicio');
  const { id } = await params;
  const sol = (await solicitacoesDoFiscal()).find((x) => x.id === id);
  if (!sol) notFound();
  return (
    <>
      <Topo usuario={usuario} ativo="fsClientes" sistema="fiscal" />
      <FichaFiscal sol={sol} podeLiberar={ehFiscal(usuario)} />
    </>
  );
}
