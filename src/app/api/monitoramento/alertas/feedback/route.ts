import { NextResponse } from 'next/server';
import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Janela do placar: votos mais antigos que isso deixam de contar (o gosto pode mudar). */
const DIAS = 180;
const RE_TIPO = /^[A-Za-z0-9]{1,40}$/;

export interface PlacarFeedback {
  /** Por tipo de alerta: votos úteis e pouco úteis (todos os usuários). */
  placar: Record<string, { util: number; pouco: number }>;
  /** Votos do usuário logado neste período, por tipo. */
  meus: Record<string, boolean>;
}

export async function GET(req: Request) {
  const u = await usuarioAtual();
  if (!u) return NextResponse.json({ erro: 'Sem acesso.' }, { status: 401 });
  const periodo = new URL(req.url).searchParams.get('periodo') ?? '';
  const sb = await supabaseServidor();
  const desde = new Date(Date.now() - DIAS * 86400000).toISOString();
  const r: PlacarFeedback = { placar: {}, meus: {} };
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from('alertas_feedback').select('tipo, periodo, usuario, util').gte('criado_em', desde).order('id').range(de, de + 999);
    if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
    for (const x of data ?? []) {
      const p = (r.placar[x.tipo] ??= { util: 0, pouco: 0 });
      if (x.util) p.util++;
      else p.pouco++;
      if (x.usuario === u.id && x.periodo === periodo) r.meus[x.tipo] = x.util;
    }
    if ((data ?? []).length < 1000) break;
  }
  return NextResponse.json(r);
}

/** { tipo, periodo, util: true | false | null } — null retira o voto. */
export async function POST(req: Request) {
  const u = await usuarioAtual();
  if (!u) return NextResponse.json({ erro: 'Sem acesso.' }, { status: 401 });
  const corpo = (await req.json().catch(() => null)) as { tipo?: unknown; periodo?: unknown; util?: unknown } | null;
  const tipo = typeof corpo?.tipo === 'string' ? corpo.tipo : '';
  const periodo = typeof corpo?.periodo === 'string' ? corpo.periodo.slice(0, 300) : '';
  const util = corpo?.util;
  if (!RE_TIPO.test(tipo) || !periodo || (util !== true && util !== false && util !== null)) {
    return NextResponse.json({ erro: 'Pedido inválido.' }, { status: 400 });
  }
  const sb = await supabaseServidor();
  const { error } =
    util === null
      ? await sb.from('alertas_feedback').delete().match({ tipo, periodo, usuario: u.id })
      : await sb.from('alertas_feedback').upsert({ tipo, periodo, usuario: u.id, util, criado_em: new Date().toISOString() }, { onConflict: 'tipo,periodo,usuario' });
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
