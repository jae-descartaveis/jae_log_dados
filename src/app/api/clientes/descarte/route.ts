import { timingSafeEqual } from 'node:crypto';
import { rodarDescarte } from '@/lib/clientes/descarte';
import { supabaseAdmin } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Regra de guarda do Cadastro de Clientes (0062): rotina diária agendada na Vercel (vercel.json, 06:00 UTC = 03:00
 * em Brasília). A Vercel manda "Authorization: Bearer <CRON_SECRET>"; sem a variável CRON_SECRET (16+ caracteres)
 * no projeto, nada roda. ?ensaio=1 só conta o que faria.
 */
export async function GET(req: Request) {
  const segredo = process.env.CRON_SECRET ?? '';
  const veio = Buffer.from(req.headers.get('authorization') ?? '');
  const certo = Buffer.from(`Bearer ${segredo}`);
  if (segredo.length < 16 || veio.length !== certo.length || !timingSafeEqual(veio, certo)) {
    return Response.json({ erro: 'Não autorizado.' }, { status: 401 });
  }
  const ensaio = new URL(req.url).searchParams.get('ensaio') === '1';
  const r = await rodarDescarte(supabaseAdmin(), ensaio);
  return Response.json(r, { status: r.erros.length ? 500 : 200 });
}
