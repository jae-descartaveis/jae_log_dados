import type { SupabaseClient } from '@supabase/supabase-js';
import type { UsuarioPortal } from '@/lib/supabase/servidor';

/**
 * Visão de cada pessoa no Vendas (11/12/2026), gravada em perfis.vendas_visao e escolhida na tela Usuários:
 *   'todas'              painel completo (todas as telas)
 *   'gerencia:<nome>'    só a tela da própria gerência (gerentes)
 *   'supervisao:<nome>'  só a tela da própria supervisão (supervisoras)
 * Administrador do Vendas e administrador de usuários veem sempre tudo. Sem visão definida, nenhuma tela.
 * Os nomes são os de vd_equipes (gerência e supervisão), os mesmos das abas do painel.
 */
export type Visao = { tipo: 'todas' } | { tipo: 'gerencia'; nome: string } | { tipo: 'supervisao'; nome: string };

export function visaoDe(u: UsuarioPortal): Visao | null {
  if (u.administrador || u.papeis.vendas === 'admin') return { tipo: 'todas' };
  const v = u.visaoVendas ?? '';
  if (v === 'todas') return { tipo: 'todas' };
  const m = v.match(/^(gerencia|supervisao):(.+)$/);
  return m ? { tipo: m[1] as 'gerencia' | 'supervisao', nome: m[2] } : null;
}

export const descreverVisao = (v: Visao) => (v.tipo === 'todas' ? 'Todas as telas' : v.tipo === 'gerencia' ? `Gerência ${v.nome}` : `Supervisão ${v.nome}`);

export interface OpcaoVisao {
  valor: string;
  rotulo: string;
}

/** Opções da tela Usuários: "Todas as telas" e cada gerência e supervisão da tabela de equipes. */
export async function opcoesVisaoVendas(sb: SupabaseClient): Promise<OpcaoVisao[]> {
  const opcoes: OpcaoVisao[] = [{ valor: 'todas', rotulo: 'Todas as telas' }];
  const { data, error } = await sb.from('vd_equipes').select('supervisao, gerencia');
  if (error || !data) return opcoes;
  const unicos = (l: (string | null)[]) => [...new Set(l.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  for (const g of unicos(data.map((d) => d.gerencia))) opcoes.push({ valor: `gerencia:${g}`, rotulo: `Gerência ${g}` });
  for (const sup of unicos(data.map((d) => d.supervisao))) opcoes.push({ valor: `supervisao:${sup}`, rotulo: `Supervisão ${sup}` });
  return opcoes;
}
