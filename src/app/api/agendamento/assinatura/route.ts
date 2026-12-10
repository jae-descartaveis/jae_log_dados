import { NextResponse } from 'next/server';
import { supabaseAdmin, usuarioAgendamentoOuFiscal } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * Assinatura salva no perfil do usuário logado (03/12/2026, Relatório de Movimentação):
 *   GET    -> { assinatura: { nome, imagem } | null }
 *   DELETE -> apaga a assinatura salva
 */
export async function GET() {
  const usuario = await usuarioAgendamentoOuFiscal();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento nem ao Fiscal.' }, { status: 401 });
  const { data, error } = await supabaseAdmin().from('ag_assinaturas').select('nome, imagem').eq('usuario_id', usuario.id).maybeSingle();
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json({ assinatura: data ?? null }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function DELETE() {
  const usuario = await usuarioAgendamentoOuFiscal();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento nem ao Fiscal.' }, { status: 401 });
  const { error } = await supabaseAdmin().from('ag_assinaturas').delete().eq('usuario_id', usuario.id);
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
