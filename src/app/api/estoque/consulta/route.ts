import { NextResponse } from 'next/server';
import { carregarBase, detalheProduto, listaConsulta } from '@/lib/estoque/consolidadoBanco';
import { normalizarCodigo } from '@/lib/estoque/picking';
import { supabaseAdmin, usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Consulta do Estoque (09/12/2026), a junção do SIG2000 com o WMS:
 *   GET                     -> { itens, lidoEm }   todos os produtos com saldo no SIG, no WMS ou com picking
 *   GET ?codigo=000479-0    -> { detalhe }         SIG (ao vivo, ou a última coleta), cadastro do Compras, giro,
 *                                                  pedidos em aberto, posições de picking e endereços do WMS
 */
export async function GET(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Estoque.' }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const sb = supabaseAdmin();
  try {
    if (q.has('codigo')) {
      const codigo = normalizarCodigo(q.get('codigo') ?? '');
      if (!codigo) return NextResponse.json({ erro: 'Código inválido. Use o código reduzido do SIG (ex.: 000479-0).' }, { status: 400 });
      return NextResponse.json({ detalhe: await detalheProduto(sb, codigo) }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const b = await carregarBase(sb, q.get('atualizar') === '1');
    return NextResponse.json({ itens: listaConsulta(b), lidoEm: b.lidoEm }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
