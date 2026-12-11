import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { RelatorioTransportadoras } from '@/components/monitoramento/transportadoras/RelatorioTransportadoras';
import { chaveDoPeriodo, intervaloDoPeriodo } from '@/lib/monitoramento/dados/agregacoes';
import { carregarCustosTransportadoras } from '@/lib/monitoramento/dados/transportadoras';
import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * Custo por transportadora do dia ou da semana (pedido de 10/12/2026), para imprimir.
 * ?visao=dia&periodo=2026-12-10 ou ?visao=semana&periodo=2026-W50. Sem período: o último dia com romaneio.
 * ?modo=detalhado (padrão: no formato do "Relatório Apuração de Frete", 11/12/2026) ou ?modo=consolidado.
 * Lê só o período consultado.
 */
export default async function PaginaTransportadoras({ searchParams }: { searchParams: Promise<{ visao?: string; periodo?: string; modo?: string }> }) {
  const usuario = await usuarioAtual();
  if (!usuario) redirect('/sem-acesso');
  const sp = await searchParams;
  const visao = sp.visao === 'semana' ? 'semana' : 'dia';
  const modo = sp.modo === 'consolidado' ? 'consolidado' : 'detalhado';
  const sb = await supabaseServidor();
  let periodo = sp.periodo ?? '';
  let intervalo = periodo ? intervaloDoPeriodo(visao, periodo) : null;
  if (!intervalo) {
    const { data } = await sb.from('romaneios_fusion').select('data').order('data', { ascending: false }).limit(1).maybeSingle();
    periodo = chaveDoPeriodo(visao, data?.data ?? new Date().toISOString().slice(0, 10));
    intervalo = intervaloDoPeriodo(visao, periodo)!;
  }
  const dados = await carregarCustosTransportadoras(sb, intervalo);
  return (
    <>
      <Topo usuario={usuario} ativo="transportadoras" />
      <RelatorioTransportadoras modo={modo} visao={visao} periodo={periodo} intervalo={intervalo} dados={dados} />
    </>
  );
}
