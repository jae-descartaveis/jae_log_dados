import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { INICIO_MOVIMENTACAO, totalizar } from '@/lib/agendamento/movimentacao';
import { diasAguardando, linhasDasChaves } from '@/lib/agendamento/movimentacaoBanco';
import { hojeSP } from '@/lib/agendamento/regras';
import { ehFiscal, supabaseAdmin, supabaseServidor, usuarioAgendamentoOuFiscal } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

const DATA = /^\d{4}-\d{2}-\d{2}$/;
/** Assinatura em PNG (data URL); a desenhada na tela fica bem abaixo disso. */
const MAX_ASSINATURA = 300_000;
const SEM_PERMISSAO = 'Só o operador ou o administrador do Fiscal assina e apaga o Relatório de movimentação.';

/**
 * Confere a senha de quem está assinando (04/12/2026), sem mexer na sessão do navegador: entra num cliente
 * à parte, sem guardar sessão, e encerra só essa entrada (scope local). A senha não é gravada nem registrada.
 */
async function senhaConfere(id: string, email: string, senha: string): Promise<boolean> {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
  if (error || !data.user) return false;
  await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
  return data.user.id === id;
}

/**
 * Histórico do Relatório de Movimentação (03/12/2026):
 *   GET ?de=&ate=  -> { relatorios, aguardando }  só os dados da lista (sem linhas nem assinatura: baixo consumo) e os dias
 *                     até ontem com nota recebida e ainda sem relatório (10/12/2026)
 *   GET ?id=       -> { relatorio }   completo, para ver e imprimir
 *   POST { data, chaves, fiscalNome, assinatura, salvarAssinatura, senha } -> { id }  grava o relatório assinado
 *        (pede a senha de quem está logado; só o Fiscal: ehFiscal)
 *        (as linhas são montadas aqui, do banco, e ficam congeladas como foram assinadas)
 *   DELETE ?id=    -> { ok }  apaga um relatório do histórico (mesma permissão de assinar)
 */
export async function GET(req: Request) {
  if (!(await usuarioAgendamentoOuFiscal())) return NextResponse.json({ erro: 'Sem acesso ao Agendamento nem ao Fiscal.' }, { status: 401 });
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
  const [{ data, error }, aguardando] = await Promise.all([
    sb
    .from('ag_relatorios_movimentacao')
    .select('id, data_de, data_ate, gerado_em, usuario_nome, fiscal_nome, quantidade, valor_total')
    .gte('data_de', de)
    .lte('data_de', ate)
    .order('data_de', { ascending: false })
    .order('gerado_em', { ascending: false })
    .limit(500),
    diasAguardando(sb, de, ate, hojeSP()).catch(() => []),
  ]);
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json({ relatorios: data ?? [], aguardando }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  const usuario = await usuarioAgendamentoOuFiscal();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento nem ao Fiscal.' }, { status: 401 });
  if (!ehFiscal(usuario)) return NextResponse.json({ erro: SEM_PERMISSAO }, { status: 403 });
  try {
    const b = (await req.json()) as { data?: string; chaves?: string[]; fiscalNome?: string; assinatura?: string; salvarAssinatura?: boolean; senha?: string };
    const data = b.data ?? '';
    const fiscalNome = (b.fiscalNome ?? '').trim();
    const assinatura = b.assinatura ?? '';
    if (!DATA.test(data) || data < INICIO_MOVIMENTACAO) throw new Error('Data inválida.');
    if (fiscalNome.length < 3) throw new Error('Informe o nome completo do fiscal.');
    if (!assinatura.startsWith('data:image/png;base64,') || assinatura.length > MAX_ASSINATURA) throw new Error('Assinatura inválida. Assine de novo.');
    if (!b.senha) throw new Error('Informe a sua senha para assinar.');
    if (!(await senhaConfere(usuario.id, usuario.email, b.senha))) {
      return NextResponse.json({ erro: 'Senha incorreta.', senha: true }, { status: 401 });
    }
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
  const usuario = await usuarioAgendamentoOuFiscal();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento nem ao Fiscal.' }, { status: 401 });
  if (!ehFiscal(usuario)) return NextResponse.json({ erro: SEM_PERMISSAO }, { status: 403 });
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ erro: 'Relatório inválido.' }, { status: 400 });
  const { data, error } = await supabaseAdmin().from('ag_relatorios_movimentacao').delete().eq('id', id).select('id');
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ erro: 'Relatório não encontrado.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
