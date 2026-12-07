import { NextResponse } from 'next/server';
import { ehGalpao, erroEndereco, fmtEndereco, normalizarCodigo, type Galpao, type NovaPosicao } from '@/lib/estoque/picking';
import { apagarPosicao, gravarPosicao, listarPicking, ocupantes } from '@/lib/estoque/pickingBanco';
import { produto } from '@/lib/estoque/produtoSig';
import { supabaseAdmin, usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

const SEM_PERMISSAO = 'Só o operador ou o administrador do Estoque altera o endereçamento.';

/**
 * Picking do Estoque (07/12/2026):
 *   GET ?galpao=85                                   -> { posicoes }
 *   POST { galpao, posicao, forcar? }                -> { id }   nova posição
 *   PATCH ?id= { galpao, posicao, forcar? }          -> { id }   altera endereço e/ou código
 *   DELETE ?id=                                      -> { ok }
 * posicao = { rua, predio, nivel, apto, codigo } (codigo vazio = disponível). Endereço já ocupado no galpão responde
 * 409 com { ocupado } até a tela confirmar (forcar: true). Leitura para todo papel; gravação para operador e admin.
 * Usa a chave secreta depois de conferir o papel (os dados do produto vêm das tabelas cp_ do Compras).
 */
export async function GET(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Estoque.' }, { status: 401 });
  const galpao = Number(new URL(req.url).searchParams.get('galpao'));
  if (!ehGalpao(galpao)) return NextResponse.json({ erro: 'Galpão inválido.' }, { status: 400 });
  try {
    return NextResponse.json({ posicoes: await listarPicking(supabaseAdmin(), galpao) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

/** Confere o corpo e o código no SIG. Devolve a posição pronta para gravar ou a resposta de erro. */
async function lerCorpo(req: Request): Promise<{ galpao: Galpao; posicao: NovaPosicao; forcar: boolean } | NextResponse> {
  const b = (await req.json().catch(() => ({}))) as { galpao?: unknown; posicao?: Record<string, unknown>; forcar?: unknown };
  const galpao = Number(b.galpao);
  if (!ehGalpao(galpao)) return NextResponse.json({ erro: 'Galpão inválido.' }, { status: 400 });
  const p = b.posicao ?? {};
  const posicao: NovaPosicao = { rua: Number(p.rua), predio: Number(p.predio), nivel: Number(p.nivel), apto: Number(p.apto), codigo: null };
  const erro = erroEndereco(posicao);
  if (erro) return NextResponse.json({ erro }, { status: 400 });
  const texto = String(p.codigo ?? '').trim();
  if (texto) {
    const codigo = normalizarCodigo(texto);
    if (!codigo) return NextResponse.json({ erro: 'Código inválido. Use o código reduzido do SIG (ex.: 000479-0).' }, { status: 400 });
    const r = await produto(supabaseAdmin(), codigo);
    if (!r.produto) return NextResponse.json({ erro: `Código ${codigo} não encontrado no SIG2000.` }, { status: 400 });
    posicao.codigo = codigo;
  }
  return { galpao, posicao, forcar: b.forcar === true };
}

async function gravar(req: Request, id: number | null) {
  const usuario = await usuarioEstoque();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Estoque.' }, { status: 401 });
  if (usuario.papel === 'leitor') return NextResponse.json({ erro: SEM_PERMISSAO }, { status: 403 });
  try {
    const c = await lerCorpo(req);
    if (c instanceof NextResponse) return c;
    const sb = supabaseAdmin();
    if (!c.forcar) {
      const ocupado = await ocupantes(sb, c.galpao, c.posicao, id);
      if (ocupado.length)
        return NextResponse.json(
          { erro: `O endereço ${fmtEndereco(c.posicao)} já tem ${ocupado.map((o) => o.codigo ?? 'uma posição disponível').join(', ')}.`, ocupado },
          { status: 409 },
        );
    }
    return NextResponse.json({ id: await gravarPosicao(sb, c.galpao, id, c.posicao, usuario) });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : 'Erro ao gravar a posição.' }, { status: 400 });
  }
}

export const POST = (req: Request) => gravar(req, null);

export async function PATCH(req: Request) {
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ erro: 'Posição inválida.' }, { status: 400 });
  return gravar(req, id);
}

export async function DELETE(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Estoque.' }, { status: 401 });
  if (usuario.papel === 'leitor') return NextResponse.json({ erro: SEM_PERMISSAO }, { status: 403 });
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ erro: 'Posição inválida.' }, { status: 400 });
  try {
    if (!(await apagarPosicao(supabaseAdmin(), id))) return NextResponse.json({ erro: 'Posição não encontrada.' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
