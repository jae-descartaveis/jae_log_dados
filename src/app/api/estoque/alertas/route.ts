import { NextResponse } from 'next/server';
import { alertasAereo, alertasPicking, carregarBase, lerCapacidades, lerParametros } from '@/lib/estoque/consolidadoBanco';
import { supabaseAdmin, usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Alerta de saldo do Estoque (09/12/2026): GET -> { picking, aereo, lidoEm, parametros }. Regras em
 * lib/estoque/consolidado.ts. ?atualizar=1 relê a base (sem ele, vale a cópia de até 5 minutos do servidor).
 */
export async function GET(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Estoque.' }, { status: 401 });
  try {
    const sb = supabaseAdmin();
    // Parâmetros e capacidades são lidos a cada chamada (fora da cópia de 5 minutos): a alteração vale na hora.
    const [b, parametros, capacidades] = await Promise.all([carregarBase(sb, new URL(req.url).searchParams.get('atualizar') === '1'), lerParametros(sb), lerCapacidades(sb)]);
    return NextResponse.json(
      { picking: alertasPicking(b, parametros, capacidades), aereo: alertasAereo(b), lidoEm: b.lidoEm, parametros },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
