import { redirect } from 'next/navigation';
import { PainelAdminAgente } from '@/components/clientes/PainelAdminAgente';
import { Topo } from '@/components/comum/Topo';
import { serasaAmbiente, serasaConfigurado, sintegraConfigurado } from '@/lib/clientes/credito/fontes';
import { carregarPainelAgente } from '@/lib/clientes/credito/painel';
import { sigConfigurado } from '@/lib/comum/sig2000';
import { usuarioPortal } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Aba Agente (18/12/2026): só administrador do portal (as analistas não mudam o agente que é comparado com elas). */
export default async function PaginaAgente() {
  const usuario = await usuarioPortal();
  if (!usuario) redirect('/inicio');
  if (!usuario.administrador) redirect('/clientes');
  const painel = await carregarPainelAgente();
  const fontes = { receita: true, sintegra: sintegraConfigurado(), serasa: serasaConfigurado(), sig: sigConfigurado() };
  return (
    <>
      <Topo usuario={usuario} ativo="cliAgente" sistema="clientes" />
      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '24px 24px 48px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PainelAdminAgente {...painel} fontesConfiguradas={fontes} serasaAmbiente={serasaAmbiente()} />
      </div>
    </>
  );
}
