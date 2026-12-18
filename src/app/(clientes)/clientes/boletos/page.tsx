import { redirect } from 'next/navigation';
import { Boletos } from '@/components/clientes/Boletos';
import { Topo } from '@/components/comum/Topo';
import { emailConfigurado, type ResumoCliente } from '@/lib/clientes/boletos';
import { supabaseAdmin, usuarioPortal } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
// "Atualizar agora" relê todos os boletos em aberto no SIG.
export const maxDuration = 300;

/** Aba Boletos (0082): lista do dia guardada, busca de cliente e envio por e-mail. Vendedor não vê. */
export default async function PaginaBoletos() {
  const usuario = await usuarioPortal();
  if (!usuario) redirect('/inicio');
  const papel = usuario.papeis.clientes;
  if (!(papel === 'admin' || papel === 'leitor' || usuario.administrador)) redirect('/clientes');
  const sb = supabaseAdmin();
  const [{ data: cfg }, { data: cart }, { data: env }] = await Promise.all([
    sb.from('cli_config').select('valor').eq('chave', 'boletos_dias_lembrete').maybeSingle(),
    sb.from('cli_boleto_carteira').select('dias, gerado_em, clientes').eq('id', 1).maybeSingle(),
    sb
      .from('cli_boleto_envios')
      .select('cliente_sig, enviado_em')
      .eq('situacao', 'enviado')
      .gte('enviado_em', new Date(Date.now() - 60 * 86_400_000).toISOString())
      .order('enviado_em', { ascending: false })
      .limit(2000),
  ]);
  const ultimos: Record<number, string> = {};
  for (const e of env ?? []) if (!ultimos[Number(e.cliente_sig)]) ultimos[Number(e.cliente_sig)] = String(e.enviado_em);
  return (
    <>
      <Topo usuario={usuario} ativo="cliBoletos" sistema="clientes" />
      <Boletos
        clientes={(cart?.clientes ?? []) as ResumoCliente[]}
        geradoEm={cart?.gerado_em ? String(cart.gerado_em) : ''}
        dias={Number(cfg?.valor ?? 5) || 0}
        diasDaLista={cart ? Number(cart.dias) : null}
        ultimos={ultimos}
        emailPronto={emailConfigurado()}
        podeConfigurar={papel === 'admin' || usuario.administrador}
      />
    </>
  );
}
