import { NextResponse } from 'next/server';
import { listarAereo } from '@/lib/estoque/consolidadoBanco';
import { ehGalpao } from '@/lib/estoque/picking';
import { supabaseAdmin, usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Aéreo do Estoque (09/12/2026): GET ?galpao=85 -> { lidoEm, posicoes }. Endereços do WMS do nível 1 para cima (última
 * leitura do robô), com os vazios do mapa, a descrição e o saldo do SIG da última coleta. Só leitura.
 */
export async function GET(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Estoque.' }, { status: 401 });
  const galpao = Number(new URL(req.url).searchParams.get('galpao'));
  if (!ehGalpao(galpao)) return NextResponse.json({ erro: 'Galpão inválido.' }, { status: 400 });
  try {
    return NextResponse.json(await listarAereo(supabaseAdmin(), galpao), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
