import { NextResponse } from 'next/server';
import { INICIO_MOVIMENTACAO } from '@/lib/agendamento/movimentacao';
import { linhasDasChaves, notasDoDia } from '@/lib/agendamento/movimentacaoBanco';
import { supabaseServidor, usuarioAgendamentoOuFiscal } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Relatório de Movimentação (03/12/2026; também do Fiscal desde 10/12/2026). Só leitura do banco (NF-e já sincronizadas pelo robô):
 *   GET ?data=AAAA-MM-DD     -> { notas }   NF-e de cada nota dos agendamentos do dia, com a situação
 *   GET ?chaves=c1,c2,...    -> { linhas }  linhas do relatório das NF-e escolhidas, na ordem pedida
 */
export async function GET(req: Request) {
  if (!(await usuarioAgendamentoOuFiscal())) return NextResponse.json({ erro: 'Sem acesso ao Agendamento nem ao Fiscal.' }, { status: 401 });
  const u = new URL(req.url).searchParams;
  const sb = await supabaseServidor();
  try {
    const chaves = u.get('chaves');
    if (chaves !== null) {
      const lista = chaves.split(',').filter((c) => /^\d{44}$/.test(c)).slice(0, 500);
      return NextResponse.json({ linhas: await linhasDasChaves(sb, lista) }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const data = u.get('data') ?? '';
    if (!DATA.test(data)) return NextResponse.json({ erro: 'Data inválida.' }, { status: 400 });
    if (data < INICIO_MOVIMENTACAO) return NextResponse.json({ notas: [] });
    return NextResponse.json({ notas: await notasDoDia(sb, data) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : 'Erro ao ler as NF-e.' }, { status: 500 });
  }
}
