import { NextResponse } from 'next/server';
import { erroParametros } from '@/lib/estoque/consolidado';
import { gravarCapacidade, gravarParametros, lerParametros, listarCapacidades } from '@/lib/estoque/consolidadoBanco';
import { normalizarCodigo } from '@/lib/estoque/picking';
import { supabaseAdmin, usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const json = (x: unknown, status = 200) => NextResponse.json(x, { status, headers: { 'Cache-Control': 'no-store' } });
const SEM_PERMISSAO = 'Só o operador ou o administrador do Estoque altera os parâmetros.';

/**
 * Parâmetros do alerta do picking (09/12/2026, migração 0048). Leitura para todo papel do Estoque; gravação para
 * operador e administrador.
 *   GET                                          -> { parametros, capacidades }
 *   PUT  { dias: {A,B,C}, faixaAlerta, faixaCritica } -> { ok }   dias por curva e faixas do alerta
 *   POST { codigo, capacidade }                  -> { ok }        capacidade do produto (null tira e volta para a curva)
 */
export async function GET() {
  const usuario = await usuarioEstoque();
  if (!usuario) return json({ erro: 'Sem acesso ao Estoque.' }, 401);
  try {
    const sb = supabaseAdmin();
    const [parametros, capacidades] = await Promise.all([lerParametros(sb), listarCapacidades(sb)]);
    return json({ parametros, capacidades });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
}

export async function PUT(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return json({ erro: 'Sem acesso ao Estoque.' }, 401);
  if (usuario.papel === 'leitor') return json({ erro: SEM_PERMISSAO }, 403);
  const b = (await req.json().catch(() => ({}))) as { dias?: Record<string, unknown>; faixaAlerta?: unknown; faixaCritica?: unknown };
  const p = {
    dias: { A: Number(b.dias?.A), B: Number(b.dias?.B), C: Number(b.dias?.C) },
    faixaAlerta: Number(b.faixaAlerta),
    faixaCritica: Number(b.faixaCritica),
  };
  const erro = erroParametros(p);
  if (erro) return json({ erro }, 400);
  try {
    await gravarParametros(supabaseAdmin(), p, usuario.nome || usuario.email);
    return json({ ok: true });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
}

export async function POST(req: Request) {
  const usuario = await usuarioEstoque();
  if (!usuario) return json({ erro: 'Sem acesso ao Estoque.' }, 401);
  if (usuario.papel === 'leitor') return json({ erro: SEM_PERMISSAO }, 403);
  const b = (await req.json().catch(() => ({}))) as { codigo?: unknown; capacidade?: unknown };
  const codigo = normalizarCodigo(String(b.codigo ?? ''));
  if (!codigo) return json({ erro: 'Código inválido. Use o código reduzido do SIG (ex.: 000479-0).' }, 400);
  const capacidade = b.capacidade === null || b.capacidade === '' ? null : Number(b.capacidade);
  if (capacidade !== null && !(Number.isFinite(capacidade) && capacidade > 0)) return json({ erro: 'Capacidade: informe uma quantidade maior que zero (ou deixe vazio para usar a curva).' }, 400);
  try {
    await gravarCapacidade(supabaseAdmin(), codigo, capacidade, usuario.nome || usuario.email);
    return json({ ok: true });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
}
