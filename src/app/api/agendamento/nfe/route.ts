import { NextResponse } from 'next/server';
import { numeroNf, periodoSobDemanda, procurarNfe, sincronizarNfe } from '@/lib/agendamento/nfe';
import { fmtData, INICIO_NFE } from '@/lib/agendamento/regras';
import { supabaseAdmin, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Itens da NF-e de uma nota do agendamento (02/12/2026), lidos do banco (ag_nfe, preenchido pelo robô).
 *   GET  /api/agendamento/nfe?nf=123456&fornecedor=Nome&data=AAAA-MM-DD  -> { nota } (null = não achou)
 *   POST (mesmos parâmetros): busca agora na API de NF-e os dias antes da data agendada e procura de novo.
 * Precisa de acesso ao Agendamento; grava com a chave secreta.
 */
function parametros(req: Request) {
  const u = new URL(req.url).searchParams;
  const nf = u.get('nf') ?? '';
  const fornecedor = u.get('fornecedor') ?? '';
  const data = u.get('data') ?? '';
  if (!numeroNf(nf)) return { erro: 'Número de NF inválido.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: 'Data inválida.' };
  if (data < INICIO_NFE) return { erro: `Itens da NF-e só para agendamentos a partir de ${fmtData(INICIO_NFE)}.` };
  return { nf, fornecedor, data };
}

export async function GET(req: Request) {
  if (!(await usuarioAgendamento())) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  const p = parametros(req);
  if ('erro' in p) return NextResponse.json({ erro: p.erro }, { status: 400 });
  try {
    const nota = await procurarNfe(supabaseAdmin(), p.nf, p.fornecedor, p.data);
    // Nota com itens não muda mais (só se for cancelada): pode ficar alguns minutos no cache do navegador.
    const cache = nota && !nota.semItens ? 'private, max-age=300' : 'no-store';
    return NextResponse.json({ nota }, { headers: { 'Cache-Control': cache } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!(await usuarioAgendamento())) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  const p = parametros(req);
  if ('erro' in p) return NextResponse.json({ erro: p.erro }, { status: 400 });
  const sb = supabaseAdmin();
  const res = await sincronizarNfe(sb, { ...periodoSobDemanda(p.data), origem: 'tela', numero: numeroNf(p.nf)! });
  try {
    const nota = await procurarNfe(sb, p.nf, p.fornecedor, p.data);
    return NextResponse.json({ nota, erro: res.ok ? undefined : res.erro }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
