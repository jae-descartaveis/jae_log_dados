import { NextResponse } from 'next/server';
import { normalizarCodigo } from '@/lib/estoque/picking';
import { produto } from '@/lib/estoque/produtoSig';
import { supabaseAdmin, usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * Produto pelo código (07/12/2026), para o formulário do Picking: GET ?codigo=000479-0 -> { produto, fonte, aviso }.
 * Descrição, estoque no AMC e último recebimento, direto do SIG2000; se o SIG não responder, da última coleta.
 */
export async function GET(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Estoque.' }, { status: 401 });
  const codigo = normalizarCodigo(new URL(req.url).searchParams.get('codigo') ?? '');
  if (!codigo) return NextResponse.json({ erro: 'Código inválido. Use o código reduzido do SIG (ex.: 000479-0).' }, { status: 400 });
  try {
    const r = await produto(supabaseAdmin(), codigo);
    if (!r.produto) return NextResponse.json({ erro: `Código ${codigo} não encontrado no SIG2000.`, codigo }, { status: 404 });
    return NextResponse.json(r, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
