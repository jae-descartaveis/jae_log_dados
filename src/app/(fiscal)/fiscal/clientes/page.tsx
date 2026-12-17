import { redirect } from 'next/navigation';
import { FiscalClientes } from '@/components/clientes/FiscalClientes';
import { Topo } from '@/components/comum/Topo';
import { solicitacoesDoFiscal } from '@/lib/clientes/fiscal';
import { ehFiscal, usuarioFiscal } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Cadastro de cliente no Fiscal (17/12/2026): fichas que esperam Pessoa e Tipo de contribuinte, e as já liberadas. */
export default async function PaginaClientesFiscal() {
  const usuario = await usuarioFiscal();
  if (!usuario) redirect('/inicio');
  const lista = await solicitacoesDoFiscal();
  return (
    <>
      <Topo usuario={usuario} ativo="fsClientes" sistema="fiscal" />
      <FiscalClientes lista={lista} podeLiberar={ehFiscal(usuario)} />
    </>
  );
}
