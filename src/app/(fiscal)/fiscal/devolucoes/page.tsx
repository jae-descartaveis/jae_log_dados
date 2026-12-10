import { redirect } from 'next/navigation';
import { Devolucoes } from '@/components/agendamento/devolucoes/Devolucoes';
import { Topo } from '@/components/comum/Topo';
import { hojeSP } from '@/lib/agendamento/regras';
import { ehFiscal, usuarioFiscal } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * Devoluções no Fiscal (10/12/2026): em cima as que aguardam liberação, embaixo as liberadas. Marcar Liberado faz a
 * devolução descer e avisa o Agendamento. Registrar continua no Recebimento do Agendamento. ?data= vem do sino.
 */
export default async function PaginaDevolucoesFiscal({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const usuario = await usuarioFiscal();
  if (!usuario) redirect('/inicio');
  const { data } = await searchParams;
  const dataAviso = data && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : null;
  return (
    <>
      <Topo usuario={usuario} ativo="fsDevolucoes" sistema="fiscal" />
      <Devolucoes key={dataAviso ?? ''} modo="fiscal" hoje={hojeSP()} dataAviso={dataAviso} podeEditar={false} podeAnalisar={ehFiscal(usuario)} nova={null} erroNova="" />
    </>
  );
}
