import type { Aviso } from '@/lib/dados/tipos';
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

/** Inconsistências das últimas 15 importações, da mais recente para a mais antiga. */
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

  return Response.json({ notificacoes }, { headers: { 'Cache-Control': 'no-store' } });
}
