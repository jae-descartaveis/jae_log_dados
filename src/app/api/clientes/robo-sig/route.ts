import { NextResponse } from 'next/server';
import { lerSenhaRobo, planoDaSolicitacao } from '@/lib/clientes/roboSig';
import { supabaseAdmin } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Plano do robô do SIG (docs/clientes/ROBO_SIG.md). Chamado pelo robô instalado no computador de quem clicou em
 * "Preencher no SIG", sem login do navegador: vale a senha de 15 minutos gerada pelo botão (lib/clientes/roboSig).
 *   GET ?t=<senha> -> { codigo, razao, doc, plano, pendentes, conferir, fonteEndereco }
 * Fica fora do login no middleware; sem senha válida, nada sai.
 */
export async function GET(req: Request) {
  const senha = new URL(req.url).searchParams.get('t') ?? '';
  const quem = lerSenhaRobo(senha);
  if (!quem) return NextResponse.json({ erro: 'Link do robô inválido ou vencido (vale 15 minutos). Clique de novo em "Preencher no SIG".' }, { status: 401 });
  const sb = supabaseAdmin();
  try {
    // Quem clicou ainda precisa ser do perfil Cadastro e estar ativo.
    const { data: p } = await sb.from('perfis').select('nome, papel_clientes, ativo').eq('id', quem.usuarioId).maybeSingle();
    if (!p || !p.ativo || p.papel_clientes !== 'admin') return NextResponse.json({ erro: 'Seu usuário não é do perfil Cadastro.' }, { status: 403 });
    const plano = await planoDaSolicitacao(sb, { id: quem.solicitacaoId });
    await sb.from('cli_historico').insert({
      solicitacao_id: quem.solicitacaoId,
      autor_id: quem.usuarioId,
      autor_nome: p.nome,
      perfil: 'cadastro',
      evento: 'Robô do SIG',
      detalhe: `Preenchimento enviado ao computador (${plano.plano.length} campos). Conferir e salvar no SIG.`,
    });
    return NextResponse.json(plano, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
