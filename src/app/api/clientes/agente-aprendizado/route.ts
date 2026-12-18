import { timingSafeEqual } from 'node:crypto';
import { rodarAprendizado } from '@/lib/clientes/credito/aprendizado';
import { supabaseAdmin } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Aprendizado do agente de crédito (0081): rotina diária da Vercel (vercel.json, 07:30 UTC = 04:30 em Brasília).
 * Importa clientes novos do SIG para a memória e grava como os clientes com 35+ dias estão pagando.
 * Mesma proteção do descarte: "Authorization: Bearer <CRON_SECRET>".
 */
export async function GET(req: Request) {
  const segredo = process.env.CRON_SECRET ?? '';
  const veio = Buffer.from(req.headers.get('authorization') ?? '');
  const certo = Buffer.from(`Bearer ${segredo}`);
  if (segredo.length < 16 || veio.length !== certo.length || !timingSafeEqual(veio, certo)) {
    return Response.json({ erro: 'Não autorizado.' }, { status: 401 });
  }
  const r = await rodarAprendizado(supabaseAdmin());
  return Response.json(r, { status: r.erros.length && !r.importados && !r.comportamentos ? 500 : 200 });
}
