import { redirect } from 'next/navigation';
import { ParametrosClientes } from '@/components/clientes/ParametrosClientes';
import { Topo } from '@/components/comum/Topo';
import { carregarBase } from '@/lib/clientes/banco';
import { carregarAgente } from '@/lib/clientes/credito/banco';
import { serasaConfigurado, sintegraConfigurado } from '@/lib/clientes/credito/fontes';
import { sigConfigurado } from '@/lib/comum/sig2000';
import { ParametrosAgente } from '@/components/clientes/ParametrosAgente';
import { usuarioClientes } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Parâmetros: só o perfil Cadastro (papel admin no sistema). */
export default async function PaginaParametrosClientes() {
  const usuario = await usuarioClientes();
  if (!usuario) redirect('/inicio');
  if (usuario.papel !== 'admin') redirect('/clientes');
  const [base, agente] = await Promise.all([carregarBase(), carregarAgente()]);
  const fontes = { receita: true, sintegra: sintegraConfigurado(), serasa: serasaConfigurado(), sig: sigConfigurado() };
  return (
    <>
      <Topo usuario={usuario} ativo="cliParametros" sistema="clientes" />
      <ParametrosClientes documentos={base.documentos} diasAlerta={base.diasAlerta} emailsCadastro={base.emailsCadastro} camposObrigatorios={base.camposObrigatorios} />
      <div style={{ maxWidth: 960, margin: '-32px auto 0', padding: '0 24px 48px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <ParametrosAgente regras={agente.regras} cfg={agente.cfg} fontesConfiguradas={fontes} />
      </div>
    </>
  );
}
