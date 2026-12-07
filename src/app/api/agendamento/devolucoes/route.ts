import { NextResponse } from 'next/server';
import { podeAnalisarDevolucao } from '@/lib/agendamento/devolucoes';
import { gravarDevolucao, lerDevolucao, listarDevolucoes, marcarAnalisada, notaDevolucao, type NovaDevolucao } from '@/lib/agendamento/devolucoesBanco';
import { sigDaNota } from '@/lib/agendamento/devolucoesSig';
import { sigConfigurado } from '@/lib/comum/sig2000';
import { supabaseAdmin, supabaseServidor, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const SEM_PERMISSAO = 'Só o operador ou o administrador do Agendamento registra e apaga devoluções.';

/**
 * Devoluções de item (04/12/2026):
 *   GET ?de=&ate=  -> { devolucoes }       lista do período (pela data da devolução)
 *   GET ?id=       -> { devolucao, nota }  uma devolução com a NF-e completa, para o PDF
 *   POST { data, chave, agendamentoId, itens: [{ nItem, quantidade, unidade, motivo }] } -> { id }
 *   PATCH ?id= { analisada: boolean } -> { devolucao }  só administrador ou Operador + Fiscal
 *   DELETE ?id=    -> { ok }
 * Só operador e administrador (leitor não lê nem grava). Leitura com a sessão do usuário (RLS, migração 0036);
 * gravação com a chave secreta.
 */
export async function GET(req: Request) {
  const usuario = await usuarioAgendamento();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  if (usuario.papel === 'leitor') return NextResponse.json({ erro: 'Só o operador ou o administrador do Agendamento acessa as devoluções.' }, { status: 403 });
  const u = new URL(req.url).searchParams;
  const sb = await supabaseServidor();
  try {
    const id = u.get('id');
    if (id) {
      const devolucao = await lerDevolucao(sb, Number(id));
      if (!devolucao) return NextResponse.json({ erro: 'Devolução não encontrada.' }, { status: 404 });
      const nota = await notaDevolucao(sb, devolucao.chave);
      // Estoque, custos, código do fornecedor, cobrança e prazo vêm do SIG2000; se falhar, o PDF sai só com o XML.
      let avisoSig = '';
      if (nota) {
        if (!sigConfigurado()) avisoSig = 'SIG2000 não configurado: o PDF sai só com os dados do XML.';
        else
          nota.sig = await sigDaNota(nota.chave).catch((e) => {
            avisoSig = `Não foi possível consultar o SIG2000 (${e instanceof Error ? e.message : e}); o PDF sai só com os dados do XML.`;
            return null;
          });
        if (sigConfigurado() && !avisoSig && !nota.sig) avisoSig = 'Esta NF ainda não foi lançada no SIG2000: estoque, custos, cobrança e prazo ficam em branco.';
      }
      return NextResponse.json({ devolucao, nota, avisoSig }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const de = u.get('de') ?? '';
    const ate = u.get('ate') ?? '';
    if (!DATA.test(de) || !DATA.test(ate) || ate < de) return NextResponse.json({ erro: 'Período inválido.' }, { status: 400 });
    return NextResponse.json({ devolucoes: await listarDevolucoes(sb, de, ate) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const usuario = await usuarioAgendamento();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  if (usuario.papel === 'leitor') return NextResponse.json({ erro: SEM_PERMISSAO }, { status: 403 });
  try {
    const b = (await req.json()) as Partial<NovaDevolucao>;
    const data = b.data ?? '';
    const chave = b.chave ?? '';
    if (!DATA.test(data)) throw new Error('Informe a data da devolução.');
    if (!/^\d{44}$/.test(chave)) throw new Error('NF-e inválida.');
    const agendamentoId = Number.isInteger(b.agendamentoId) && Number(b.agendamentoId) > 0 ? Number(b.agendamentoId) : null;
    const itens = (Array.isArray(b.itens) ? b.itens : []).slice(0, 500).map((i, n) => {
      const quantidade = Number(i?.quantidade);
      const unidade = String(i?.unidade ?? '').trim().slice(0, 20);
      const motivo = String(i?.motivo ?? '').trim().slice(0, 500);
      if (!Number.isInteger(i?.nItem)) throw new Error(`Linha ${n + 1}: item inválido.`);
      if (!(quantidade > 0)) throw new Error(`Linha ${n + 1}: informe a quantidade.`);
      if (!unidade) throw new Error(`Linha ${n + 1}: informe a unidade.`);
      if (!motivo) throw new Error(`Linha ${n + 1}: informe o motivo.`);
      return { nItem: i.nItem, quantidade, unidade, motivo };
    });
    if (!itens.length) throw new Error('Escolha pelo menos um item.');
    const id = await gravarDevolucao(supabaseAdmin(), { data, chave, agendamentoId, itens }, usuario);
    return NextResponse.json({ id });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : 'Erro ao salvar a devolução.' }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const usuario = await usuarioAgendamento();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  if (usuario.papel === 'leitor') return NextResponse.json({ erro: SEM_PERMISSAO }, { status: 403 });
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ erro: 'Devolução inválida.' }, { status: 400 });
  const sb = supabaseAdmin();
  // PDFs revisados (descida, 07/12/2026): os registros caem junto (cascade); os arquivos saem do Storage.
  const { data: retornos } = await sb.from('ag_devolucoes_retornos').select('caminho').eq('devolucao_id', id);
  const { data, error } = await sb.from('ag_devolucoes').delete().eq('id', id).select('id');
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ erro: 'Devolução não encontrada.' }, { status: 404 });
  if (retornos?.length) await sb.storage.from('devolucoes').remove(retornos.map((r) => r.caminho));
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request) {
  const usuario = await usuarioAgendamento();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  if (!podeAnalisarDevolucao(usuario)) return NextResponse.json({ erro: 'Só o administrador do Agendamento ou o Operador + Fiscal marca a devolução como analisada.' }, { status: 403 });
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ erro: 'Devolução inválida.' }, { status: 400 });
  try {
    const b = (await req.json()) as { analisada?: unknown };
    if (typeof b.analisada !== 'boolean') throw new Error('Informe se a devolução foi analisada.');
    const devolucao = await marcarAnalisada(supabaseAdmin(), id, b.analisada, usuario);
    if (!devolucao) return NextResponse.json({ erro: 'Devolução não encontrada.' }, { status: 404 });
    return NextResponse.json({ devolucao });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : 'Erro ao marcar a devolução.' }, { status: 400 });
  }
}
