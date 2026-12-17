import { NextResponse } from 'next/server';
import { supabaseServidor, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '@/lib/supabase/servidor';

/**
 * BI de Vendas: entrega o resultado pronto (schema bi do banco, atualizado todo dia às 06:50 pelo sync do SIG).
 * Quem pode ver é decidido pela função bi-dados, pela tabela bi.acessos (e-mail ativo).
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  const sb = await supabaseServidor();
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return NextResponse.json({ erro: 'sem login' }, { status: 401 });
  const r = await fetch(`${SUPABASE_URL}/functions/v1/bi-dados`, {
    headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_PUBLISHABLE_KEY },
    cache: 'no-store',
  });
  // Repassa o corpo em streaming (r.body), sem carregar tudo na memória: o JSON tem ~8 MB e a Vercel limita
  // a 4,5 MB a resposta que não é em streaming.
  return new NextResponse(r.body, {
    status: r.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  });
}
