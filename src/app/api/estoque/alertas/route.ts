import { NextResponse } from 'next/server';
import { DIAS_PICKING } from '@/lib/estoque/consolidado';
import { alertasAereo, alertasPicking, carregarBase } from '@/lib/estoque/consolidadoBanco';
import { supabaseAdmin, usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Alerta de saldo do Estoque (09/12/2026): GET -> { picking, aereo, lidoEm, diasPicking }. Regras em
 * lib/estoque/consolidado.ts. ?atualizar=1 relê a base (sem ele, vale a cópia de até 5 minutos do servidor).
 */
export async function GET(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Estoque.' }, { status: 401 });
  try {
    const b = await carregarBase(supabaseAdmin(), new URL(req.url).searchParams.get('atualizar') === '1');
    return NextResponse.json(
      { picking: alertasPicking(b), aereo: alertasAereo(b), lidoEm: b.lidoEm, diasPicking: DIAS_PICKING },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
