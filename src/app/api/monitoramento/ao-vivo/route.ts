import { hojeSaoPaulo, lerDiaAoVivo } from '@/lib/monitoramento/google/planilha-diaria';
import { usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Dia em andamento lido direto da planilha diária (nada é gravado). ?data=AAAA-MM-DD para outro dia. */
export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return Response.json({ erro: 'Não autorizado.' }, { status: 401 });
  const url = new URL(req.url);
  const pedida = url.searchParams.get('data');
  const data = pedida && /^\d{4}-\d{2}-\d{2}$/.test(pedida) ? pedida : hojeSaoPaulo();
  const r = await lerDiaAoVivo(data, url.searchParams.get('forcar') === '1');
  return Response.json(r, { headers: { 'Cache-Control': 'no-store' } });
}
