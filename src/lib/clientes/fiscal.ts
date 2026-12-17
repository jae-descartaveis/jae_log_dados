import 'server-only';
import { supabaseServidor } from '@/lib/supabase/servidor';
import { montar } from './banco';
import type { Solicitacao } from './tipos';

/**
 * Cadastro de Clientes no Fiscal (17/12/2026, migração 0078): as solicitações que esperam o Fiscal (Pessoa e Tipo de
 * contribuinte do SIG) e as liberadas nos últimos 60 dias. Lidas pela função cli_fiscal_solicitacoes, que confere no
 * banco se quem está logado é do Fiscal (o Fiscal não tem perfil no módulo de clientes, então não lê a tabela direto).
 */
export async function solicitacoesDoFiscal(): Promise<Solicitacao[]> {
  const sb = await supabaseServidor();
  const { data, error } = await sb.rpc('cli_fiscal_solicitacoes');
  if (error) throw new Error(`Não foi possível ler as solicitações: ${error.message}`);
  return ((data ?? []) as Record<string, unknown>[]).map((l) => {
    const nomes = new Map<string, string>();
    if (l.vendedor_id) nomes.set(String(l.vendedor_id), String(l.vendedor_nome ?? ''));
    if (l.fiscal_por) nomes.set(String(l.fiscal_por), String(l.fiscal_nome ?? ''));
    return montar(l, nomes);
  });
}
