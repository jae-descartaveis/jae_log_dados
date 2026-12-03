import { NextResponse } from 'next/server';
import { INICIO_MOVIMENTACAO, totalizar } from '@/lib/agendamento/movimentacao';
import { linhasDasChaves } from '@/lib/agendamento/movimentacaoBanco';
import { supabaseAdmin, supabaseServidor, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

const DATA = /^\d{4}-\d{2}-\d{2}$/;
/** Assinatura em PNG (data URL); a desenhada na tela fica bem abaixo disso. */
const MAX_ASSINATURA = 300_000;

/**
 * Histórico do Relatório de Movimentação (03/12/2026):
 *   GET ?de=&ate=  -> { relatorios }  só os dados da lista (sem linhas nem assinatura: baixo consumo)
 *   GET ?id=       -> { relatorio }   completo, para ver e imprimir
 *   POST { data, chaves, fiscalNome, assinatura, salvarAssinatura } -> { id }  grava o relatório assinado
 *        (as linhas são montadas aqui, do banco, e ficam congeladas como foram assinadas)
 *   DELETE ?id=    -> { ok }  apaga um relatório do histórico (quem não é só leitor)
 */
export async function GET(req: Request) {
  if (!(await usuarioAgendamento())) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  const u = new URL(req.url).searchParams;
  const sb = await supabaseServidor();
  const id = u.get('id');
  if (id) {
    const { data, error } = await sb.from('ag_relatorios_movimentacao').select('*').eq('id', Number(id)).maybeSingle();
    if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ erro: 'Relatório não encontrado.' }, { status: 404 });
    // Relatório assinado não muda: o navegador pode guardar.
    return NextResponse.json({ relatorio: data }, { headers: { 'Cache-Control': 'private, max-age=3600' } });
  }
  const de = u.get('de') ?? '';
  const ate = u.get('ate') ?? '';
  if (!DATA.test(de) || !DATA.test(ate) || ate < de) return NextResponse.json({ erro: 'Período inválido.' }, { status: 400 });
  const { data, error } = await sb
    .from('ag_relatorios_movimentacao')
    .select('id, data_de, data_ate, gerado_em, usuario_nome, fiscal_nome, quantidade, valor_total')
    .gte('data_de', de)
    .lte('data_de', ate)
    .order('data_de', { ascending: false })
    .order('gerado_em', { ascending: false })
    .limit(500);
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json({ relatorios: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  const usuario = await usuarioAgendamento();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  if (usuario.papel === 'leitor') return NextResponse.json({ erro: 'Seu acesso ao Agendamento é só de leitura.' }, { status: 403 });
  try {
    const b = (await req.json()) as { data?: string; chaves?: string[]; fiscalNome?: string; assinatura?: string; salvarAssinatura?: boolean };
    const data = b.data ?? '';
    const fiscalNome = (b.fiscalNome ?? '').trim();
    const assinatura = b.assinatura ?? '';
    if (!DATA.test(data) || data < INICIO_MOVIMENTACAO) throw new Error('Data inválida.');
    if (fiscalNome.length < 3) throw new Error('Informe o nome completo do fiscal.');
    if (!assinatura.startsWith('data:image/png;base64,') || assinatura.length > MAX_ASSINATURA) throw new Error('Assinatura inválida. Assine de novo.');
    const chaves = (b.chaves ?? []).filter((c) => /^\d{44}$/.test(c)).slice(0, 500);
    const sb = supabaseAdmin();
    const linhas = await linhasDasChaves(sb, chaves);
    if (!linhas.length) throw new Error('Nenhuma NF-e válida para o relatório.');
    const totais = totalizar(linhas);
    const { data: novo, error } = await sb
      .from('ag_relatorios_movimentacao')
      .insert({
        data_de: data,
        data_ate: data,
        gerado_por: usuario.id,
        usuario_nome: usuario.nome,
        fiscal_nome: fiscalNome,
        assinatura,
        chaves: linhas.map((l) => l.chave),
        quantidade: linhas.length,
        valor_total: totais.total,
        linhas,
        totais,
      })
      .select('id, gerado_em')
      .single();
    if (error) throw new Error(error.message);
    if (b.salvarAssinatura) {
      const { error: e2 } = await sb.from('ag_assinaturas').upsert({ usuario_id: usuario.id, nome: fiscalNome, imagem: assinatura, atualizado_em: new Date().toISOString() });
      if (e2) throw new Error(`Relatório salvo, mas a assinatura não foi guardada no perfil: ${e2.message}`);
    }
    return NextResponse.json({ id: Number(novo.id), geradoEm: novo.gerado_em });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : 'Erro ao salvar o relatório.' }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const usuario = await usuarioAgendamento();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  if (usuario.papel === 'leitor') return NextResponse.json({ erro: 'Seu acesso ao Agendamento é só de leitura.' }, { status: 403 });
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ erro: 'Relatório inválido.' }, { status: 400 });
  const { data, error } = await supabaseAdmin().from('ag_relatorios_movimentacao').delete().eq('id', id).select('id');
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ erro: 'Relatório não encontrado.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
