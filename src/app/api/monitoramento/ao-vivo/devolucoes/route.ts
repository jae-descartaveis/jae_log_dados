import { hojeSaoPaulo } from '@/lib/monitoramento/google/planilha-diaria';
import { lerDevolucoesDoDia } from '@/lib/monitoramento/google/planilha-devolucoes';
import { usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Devoluções do dia lidas agora da planilha online de devoluções (nada é gravado). ?data=AAAA-MM-DD. */
export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return Response.json({ erro: 'Não autorizado.' }, { status: 401 });
  const url = new URL(req.url);
  const pedida = url.searchParams.get('data');
  const data = pedida && /^\d{4}-\d{2}-\d{2}$/.test(pedida) ? pedida : hojeSaoPaulo();
  return Response.json(await lerDevolucoesDoDia(data, url.searchParams.get('forcar') === '1'), { headers: { 'Cache-Control': 'no-store' } });
}
