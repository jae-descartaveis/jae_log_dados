import { NextResponse } from 'next/server';
import { carregarLista, diasComAgendamento, primeiraDataAgendamento } from '@/lib/agendamento/banco';
import { supabaseServidor, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Maior período por chamada: a resposta de uma função na Vercel tem limite de 4,5 MB (um ano inteiro passa disso). */
const MAX_DIAS = 186;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Agendamentos por período (02/12/2026), para as telas pedirem só o que precisam em vez de a base inteira:
 *   GET /api/agendamento/lista?de=AAAA-MM-DD&ate=AAAA-MM-DD  -> { lista }  (até MAX_DIAS dias; a tela divide)
 *   GET /api/agendamento/lista?resumo=1                       -> { primeira, dias } (data mais antiga e dias com
 *                                                                agendamento nos indicadores, para o Dashboard)
 * Lê com a sessão do usuário (RLS do Agendamento).
 */
export async function GET(req: Request) {
  if (!(await usuarioAgendamento())) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  const u = new URL(req.url).searchParams;
  const sb = await supabaseServidor();
  const semCache = { 'Cache-Control': 'no-store' };
  try {
    if (u.get('resumo')) {
      const [primeira, dias] = await Promise.all([primeiraDataAgendamento(sb), diasComAgendamento(sb)]);
      return NextResponse.json({ primeira, dias }, { headers: semCache });
    }
    const de = u.get('de') ?? '';
    const ate = u.get('ate') ?? '';
    if (!DATA.test(de) || !DATA.test(ate) || ate < de) return NextResponse.json({ erro: 'Período inválido.' }, { status: 400 });
    if ((Date.parse(ate) - Date.parse(de)) / 86_400_000 > MAX_DIAS) return NextResponse.json({ erro: `Período maior que ${MAX_DIAS} dias.` }, { status: 400 });
    return NextResponse.json({ lista: await carregarLista(sb, de, ate) }, { headers: semCache });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : 'Erro ao ler os agendamentos.' }, { status: 500 });
  }
}
