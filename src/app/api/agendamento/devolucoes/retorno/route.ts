import { NextResponse } from 'next/server';
import { RETORNO_MAX_BYTES } from '@/lib/agendamento/devolucoes';
import { lerDevolucao } from '@/lib/agendamento/devolucoesBanco';
import { supabaseAdmin, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

const BUCKET = 'devolucoes';
const SEM_PERMISSAO = 'Só o operador ou o administrador do Agendamento anexa o PDF revisado.';

/**
 * Descida das devoluções (07/12/2026): o PDF revisado que volta, associado a uma devolução que subiu.
 * O arquivo vai direto do navegador para o Storage (bucket privado "devolucoes", migração 0039) por um link de
 * envio assinado, porque a Vercel não aceita corpo de requisição acima de 4,5 MB.
 *   POST { etapa: 'link', devolucaoId, nome, tamanho }              -> { caminho, token }
 *   POST { etapa: 'confirmar', devolucaoId, caminho, nome, observacao } -> { devolucao }
 *   GET ?id=     -> redireciona para um link temporário (5 min) do PDF
 *   DELETE ?id=  -> { devolucao }  quem anexou ou o administrador do Agendamento
 */
export async function POST(req: Request) {
  const usuario = await usuarioAgendamento();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  if (usuario.papel === 'leitor') return NextResponse.json({ erro: SEM_PERMISSAO }, { status: 403 });
  const sb = supabaseAdmin();
  try {
    const b = (await req.json()) as { etapa?: string; devolucaoId?: unknown; nome?: unknown; tamanho?: unknown; caminho?: unknown; observacao?: unknown };
    const devolucaoId = Number(b.devolucaoId);
    if (!Number.isInteger(devolucaoId) || devolucaoId <= 0) throw new Error('Escolha a devolução.');
    const nome = String(b.nome ?? '').trim().slice(0, 200);
    if (!/\.pdf$/i.test(nome)) throw new Error('Anexe um arquivo PDF.');
    if (!(await lerDevolucao(sb, devolucaoId))) return NextResponse.json({ erro: 'Devolução não encontrada.' }, { status: 404 });

    if (b.etapa === 'link') {
      const tamanho = Number(b.tamanho);
      if (!(tamanho > 0)) throw new Error('O arquivo está vazio.');
      if (tamanho > RETORNO_MAX_BYTES) throw new Error(`O PDF passa de ${RETORNO_MAX_BYTES / 1024 / 1024} MB.`);
      const caminho = `${devolucaoId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.pdf`;
      const { data, error } = await sb.storage.from(BUCKET).createSignedUploadUrl(caminho);
      if (error) throw new Error(error.message);
      return NextResponse.json({ caminho, token: data.token });
    }

    if (b.etapa === 'confirmar') {
      const caminho = String(b.caminho ?? '');
      if (!new RegExp(`^${devolucaoId}/\\d+-[0-9a-f]{8}\\.pdf$`).test(caminho)) throw new Error('Arquivo inválido.');
      // Confere no Storage que o envio terminou e pega o tamanho real.
      const [pasta, arquivo] = caminho.split('/');
      const { data: achados, error: e1 } = await sb.storage.from(BUCKET).list(pasta, { search: arquivo, limit: 1 });
      if (e1) throw new Error(e1.message);
      const obj = achados?.find((o) => o.name === arquivo);
      if (!obj) throw new Error('O PDF não chegou ao servidor. Tente anexar de novo.');
      const tamanho = Number((obj.metadata as { size?: number } | null)?.size ?? 0) || 1;
      const observacao = String(b.observacao ?? '').trim().slice(0, 500);
      const { error: e2 } = await sb
        .from('ag_devolucoes_retornos')
        .insert({ devolucao_id: devolucaoId, caminho, nome_arquivo: nome, tamanho, observacao, enviado_por: usuario.id, usuario_nome: usuario.nome });
      if (e2) {
        await sb.storage.from(BUCKET).remove([caminho]);
        throw new Error(e2.message);
      }
      return NextResponse.json({ devolucao: await lerDevolucao(sb, devolucaoId) });
    }

    throw new Error('Etapa inválida.');
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : 'Erro ao anexar o PDF.' }, { status: 400 });
  }
}

export async function GET(req: Request) {
  const usuario = await usuarioAgendamento();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  if (usuario.papel === 'leitor') return NextResponse.json({ erro: 'Só o operador ou o administrador do Agendamento acessa as devoluções.' }, { status: 403 });
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ erro: 'PDF inválido.' }, { status: 400 });
  const sb = supabaseAdmin();
  const { data, error } = await sb.from('ag_devolucoes_retornos').select('caminho').eq('id', id).maybeSingle();
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ erro: 'PDF não encontrado.' }, { status: 404 });
  const { data: link, error: e2 } = await sb.storage.from(BUCKET).createSignedUrl(data.caminho, 300);
  if (e2 || !link) return NextResponse.json({ erro: e2?.message ?? 'Erro ao abrir o PDF.' }, { status: 500 });
  return NextResponse.redirect(link.signedUrl, { headers: { 'Cache-Control': 'no-store' } });
}

export async function DELETE(req: Request) {
  const usuario = await usuarioAgendamento();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  if (usuario.papel === 'leitor') return NextResponse.json({ erro: SEM_PERMISSAO }, { status: 403 });
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ erro: 'PDF inválido.' }, { status: 400 });
  const sb = supabaseAdmin();
  const { data, error } = await sb.from('ag_devolucoes_retornos').select('devolucao_id,caminho,enviado_por').eq('id', id).maybeSingle();
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ erro: 'PDF não encontrado.' }, { status: 404 });
  if (usuario.papel !== 'admin' && data.enviado_por !== usuario.id)
    return NextResponse.json({ erro: 'Só quem anexou ou o administrador do Agendamento remove o PDF revisado.' }, { status: 403 });
  const { error: e2 } = await sb.from('ag_devolucoes_retornos').delete().eq('id', id);
  if (e2) return NextResponse.json({ erro: e2.message }, { status: 500 });
  await sb.storage.from(BUCKET).remove([data.caminho]);
  return NextResponse.json({ devolucao: await lerDevolucao(sb, Number(data.devolucao_id)) });
}
