import { NextResponse } from 'next/server';
import { hojeSP } from '@/lib/agendamento/regras';
import { sincronizarWms } from '@/lib/agendamento/wms';
import { supabaseAdmin, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * POST /api/agendamento/wms?data=AAAA-MM-DD (padrão: hoje): puxa do WMS o início e o fim da contagem das NFs
 * do dia. Chamada pelas telas Ao vivo e Recebimento a cada minuto; o WMS é consultado no máximo uma vez por
 * minuto por dia, mesmo com várias telas abertas. Precisa de acesso ao Agendamento; grava com a chave secreta.
 */
export async function POST(req: Request) {
  const usuario = await usuarioAgendamento();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  const data = new URL(req.url).searchParams.get('data') ?? hojeSP();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return NextResponse.json({ erro: 'Data inválida.' }, { status: 400 });
  return NextResponse.json(await sincronizarWms(supabaseAdmin(), data));
}
