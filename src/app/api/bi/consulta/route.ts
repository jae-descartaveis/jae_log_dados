import { NextResponse } from 'next/server';
import { supabaseServidor, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '@/lib/supabase/servidor';

/**
 * BI de Vendas, aba Consulta (evolução e romaneio): repassa o pedido (JSON) para a função bi-consulta,
 * que confere o e-mail em bi.acessos e roda a consulta no schema bi. O corpo volta em streaming (pode passar de 4,5 MB).
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  const sb = await supabaseServidor();
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return NextResponse.json({ erro: 'sem login' }, { status: 401 });
  const corpo = await req.text();
  if (corpo.length > 300_000) return NextResponse.json({ erro: 'pedido grande demais' }, { status: 413 });
  const r = await fetch(`${SUPABASE_URL}/functions/v1/bi-consulta`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: corpo,
    cache: 'no-store',
  });
  return new NextResponse(r.body, {
    status: r.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  });
}
