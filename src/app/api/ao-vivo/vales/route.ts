import { hojeSaoPaulo } from '@/lib/google/planilha-diaria';
import { lerValesDoDia } from '@/lib/google/planilha-vales';
import { usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Vales do dia lidos agora da planilha "VALES (ACOMPANHAMENTO)" (nada é gravado). ?data=AAAA-MM-DD. */
export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return Response.json({ erro: 'Não autorizado.' }, { status: 401 });
  const url = new URL(req.url);
  const pedida = url.searchParams.get('data');
  const data = pedida && /^\d{4}-\d{2}-\d{2}$/.test(pedida) ? pedida : hojeSaoPaulo();
  const r = await lerValesDoDia(data, url.searchParams.get('forcar') === '1');
  return Response.json(r, { headers: { 'Cache-Control': 'no-store' } });
}
