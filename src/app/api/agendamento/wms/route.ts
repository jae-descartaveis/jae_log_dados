import { NextResponse } from 'next/server';
import { lerEquipe } from '@/lib/agendamento/equipe';
import { hojeSP } from '@/lib/agendamento/regras';
import { sincronizarWms } from '@/lib/agendamento/wms';
import { supabaseAdmin, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * POST /api/agendamento/wms?data=AAAA-MM-DD (padrão: hoje): puxa do WMS o início e o fim da contagem das NFs
 * do dia e, no dia de hoje, quem da equipe está conferindo. Chamada pelas telas Ao vivo e Recebimento a cada
 * minuto (e logo depois de uma mudança na equipe); o WMS é consultado no máximo uma vez por minuto por dia.
 * Devolve o resultado e a equipe de hoje. Precisa de acesso ao Agendamento; grava com a chave secreta.
 */
export async function POST(req: Request) {
  const usuario = await usuarioAgendamento();
  if (!usuario) return NextResponse.json({ erro: 'Sem acesso ao Agendamento.' }, { status: 401 });
  const data = new URL(req.url).searchParams.get('data') ?? hojeSP();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return NextResponse.json({ erro: 'Data inválida.' }, { status: 400 });
  const sb = supabaseAdmin();
  const res = await sincronizarWms(sb, data, { modo: 'tela' });
  return NextResponse.json({ ...res, equipe: await lerEquipe(sb, hojeSP()) });
}
