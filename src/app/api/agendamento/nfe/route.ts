import { NextResponse } from 'next/server';
import { notasDoFornecedor, numeroNf, pedirBuscaNfe, procurarNfe, ultimoPedidoNfe } from '@/lib/agendamento/nfe';
import { fmtData, INICIO_NFE } from '@/lib/agendamento/regras';
import { supabaseAdmin, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Itens da NF-e de uma nota do agendamento (02/12/2026), lidos do banco (ag_nfe, preenchido pelo robô).
 *   GET  /api/agendamento/nfe?nf=123456&fornecedor=Nome&data=AAAA-MM-DD
 *        -> { nota, pedido, parecidas } (nota null = não achou; parecidas = notas recentes do mesmo fornecedor)
 *   POST (mesmos parâmetros): botão "Buscar agora" (10/12/2026). Só registra o pedido em ag_nfe_pedidos: a API
 *        de NF-e não aceita conexões do servidor do site, e o robô do computador da empresa atende em até 2 minutos.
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
    const sb = supabaseAdmin();
    const [nota, pedido] = await Promise.all([procurarNfe(sb, p.nf, p.fornecedor, p.data), ultimoPedidoNfe(sb, { nf: p.nf, fornecedor: p.fornecedor, dataAgenda: p.data }).catch(() => null)]);
    const parecidas = nota ? [] : await notasDoFornecedor(sb, p.fornecedor, p.data);
    // Nota com itens não muda mais (só se for cancelada): pode ficar alguns minutos no cache do navegador.
    const cache = nota && !nota.semItens ? 'private, max-age=300' : 'no-store';
    return NextResponse.json({ nota, pedido, parecidas }, { headers: { 'Cache-Control': cache } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const u = await usuarioAgendamento();
  if (!u) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  if (u.papel === 'leitor') return NextResponse.json({ erro: 'Perfil leitor não pode pedir a busca.' }, { status: 403 });
  const p = parametros(req);
  if ('erro' in p) return NextResponse.json({ erro: p.erro }, { status: 400 });
  try {
    const pedido = await pedirBuscaNfe(supabaseAdmin(), { nf: p.nf, fornecedor: p.fornecedor, dataAgenda: p.data }, u.nome || u.email);
    return NextResponse.json({ pedido }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
