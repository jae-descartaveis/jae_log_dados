import type { SupabaseClient } from '@supabase/supabase-js';
import { conferirDevolucoes, type DivergenciaDia } from '@/lib/monitoramento/dados/conferencia-devolucoes';
import type { Aviso } from '@/lib/monitoramento/dados/tipos';
import { hojeSaoPaulo } from '@/lib/monitoramento/google/planilha-diaria';
import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Tipos de aviso que indicam dado inconsistente na planilha (o de permissão não entra). */
const INCONSISTENCIA: Aviso['tipo'][] = ['rejeitada', 'data_corrigida', 'fechamento', 'percentual', 'motivo_fora_catalogo', 'duplicada'];

export interface Notificacao {
  importacaoId: number;
  arquivo: string;
  origem: string;
  em: string;
  avisos: Aviso[];
}

/** Janela da conferência planilha do dia × base de devoluções (regra 57). */
const DIAS_CONFERENCIA = 60;

async function todas<T>(sb: SupabaseClient, tabela: string, colunas: string, desde: string): Promise<T[]> {
  const r: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from(tabela).select(colunas).gte('data', desde).order('id').range(de, de + 999);
    if (error) throw new Error(error.message);
    r.push(...(data as T[]));
    if ((data ?? []).length < 1000) return r;
  }
}

/** Dias em que a planilha do dia e a base de devoluções não batem (sempre recalculado: some quando corrigido). */
async function divergencias(sb: SupabaseClient): Promise<DivergenciaDia[]> {
  const desde = new Date(Date.parse(`${hojeSaoPaulo()}T00:00:00Z`) - DIAS_CONFERENCIA * 86_400_000).toISOString().slice(0, 10);
  const [ops, devs] = await Promise.all([
    todas<{ data: string; rota: string; veiculo: string; cancelamento: number; reentrega: number }>(sb, 'entregas', 'data,rota,veiculo,cancelamento,reentrega', desde),
    todas<{ data: string; tratativa: string | null; veiculo: string | null }>(sb, 'devolucoes', 'data,tratativa,veiculo', desde),
  ]);
  return conferirDevolucoes(ops, devs);
}

/** Inconsistências das últimas 15 importações (da mais recente para a mais antiga) e divergências abertas. */
export async function GET() {
  const usuario = await usuarioAtual();
  if (!usuario) return Response.json({ erro: 'Não autorizado.' }, { status: 401 });
  const sb = await supabaseServidor();
  const { data, error } = await sb
    .from('importacoes')
    .select('id, arquivo_nome, origem, criado_em, avisos')
    .order('id', { ascending: false })
    .limit(15);
  if (error) return Response.json({ erro: error.message }, { status: 500 });

  const notificacoes: Notificacao[] = (data ?? [])
    .map((i) => ({
      importacaoId: i.id as number,
      arquivo: (i.arquivo_nome as string) ?? '',
      origem: i.origem as string,
      em: i.criado_em as string,
      avisos: ((i.avisos as Aviso[]) ?? []).filter((a) => INCONSISTENCIA.includes(a.tipo)),
    }))
    .filter((n) => n.avisos.length > 0);

  const div = await divergencias(sb).catch(() => [] as DivergenciaDia[]);
  return Response.json({ notificacoes, divergencias: div }, { headers: { 'Cache-Control': 'no-store' } });
}
