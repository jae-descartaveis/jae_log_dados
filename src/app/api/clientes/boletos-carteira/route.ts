import { timingSafeEqual } from 'node:crypto';
import { atualizarCarteira } from '@/lib/clientes/boletos';
import { supabaseAdmin } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Aba Boletos (0082): rotina da Vercel (vercel.json, 09:40 UTC = 06:40 em Brasília) regrava a lista do dia. */
export async function GET(req: Request) {
  const segredo = process.env.CRON_SECRET ?? '';
  const veio = Buffer.from(req.headers.get('authorization') ?? '');
  const certo = Buffer.from(`Bearer ${segredo}`);
  if (segredo.length < 16 || veio.length !== certo.length || !timingSafeEqual(veio, certo)) {
    return Response.json({ erro: 'Não autorizado.' }, { status: 401 });
  }
  return Response.json(await atualizarCarteira(supabaseAdmin()));
}
