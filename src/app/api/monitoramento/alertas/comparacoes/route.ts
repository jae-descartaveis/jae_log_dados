import { NextResponse } from 'next/server';
import { chaveDoPeriodo, chavesPeriodo, fmtPeriodo, type Visao } from '@/lib/monitoramento/dados/agregacoes';
import { carregarBase } from '@/lib/monitoramento/dados/fonte-banco';
import type { Devolucao, Entrega } from '@/lib/monitoramento/dados/tipos';
import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Pontos de comparação do feed de alertas (pedido de 24/11/2026): o período equivalente anterior
 * (dia anterior com operação, semana anterior, mês anterior) e o mesmo período um ano antes.
 * Só para um período único (um dia, uma semana ou um mês).
 */
export interface Referencia {
  tipo: 'anterior' | 'anoAnterior';
  visao: Visao;
  periodo: string;
  rotulo: string;
  entregas: Entrega[];
  devolucoes: Devolucao[];
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Segunda-feira da semana ISO "AAAA-Www". */
function segundaDaSemana(chave: string): Date {
  const [a, w] = [Number(chave.slice(0, 4)), Number(chave.slice(6))];
  const jan4 = new Date(Date.UTC(a, 0, 4));
  const seg = new Date(jan4);
  seg.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() || 7) - 1) + (w - 1) * 7);
  return seg;
}

export async function GET(req: Request) {
  const u = await usuarioAtual();
  if (!u) return NextResponse.json({ erro: 'Sem acesso.' }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const visao: Visao = sp.get('visao') === 'semana' ? 'semana' : sp.get('visao') === 'mes' ? 'mes' : 'dia';
  const k = chavesPeriodo(sp.get('periodo') ?? '');
  if (k.length !== 1) return NextResponse.json({ referencias: [] });
  const p = k[0];
  const sb = await supabaseServidor();

  let anterior: string | null = null;
  let anoAnterior: string | null = null;
  if (visao === 'dia' && /^\d{4}-\d{2}-\d{2}$/.test(p)) {
    const { data } = await sb.rpc('datas_disponiveis');
    const dias = ((data ?? []) as { data: string; operacoes: number }[]).filter((x) => Number(x.operacoes) > 0).map((x) => x.data).sort();
    anterior = [...dias].reverse().find((d) => d < p) ?? null;
    const ano = `${Number(p.slice(0, 4)) - 1}${p.slice(4)}`;
    anoAnterior = ano.endsWith('02-29') ? ano.replace('02-29', '02-28') : ano;
  } else if (visao === 'semana' && /^\d{4}-W\d{2}$/.test(p)) {
    const seg = segundaDaSemana(p);
    seg.setUTCDate(seg.getUTCDate() - 7);
    anterior = chaveDoPeriodo('semana', iso(seg));
    anoAnterior = `${Number(p.slice(0, 4)) - 1}${p.slice(4)}`;
  } else if (visao === 'mes' && /^\d{4}-\d{2}$/.test(p)) {
    const [a, m] = [Number(p.slice(0, 4)), Number(p.slice(5, 7))];
    anterior = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
    anoAnterior = `${a - 1}-${p.slice(5, 7)}`;
  }

  const pedidos: [Referencia['tipo'], string][] = [];
  if (anterior) pedidos.push(['anterior', anterior]);
  if (anoAnterior) pedidos.push(['anoAnterior', anoAnterior]);
  try {
    const referencias = (
      await Promise.all(
        pedidos.map(async ([tipo, periodo]): Promise<Referencia | null> => {
          const base = await carregarBase(sb, { visao, periodo });
          if (!base.entregas.length) return null;
          return { tipo, visao, periodo, rotulo: fmtPeriodo(visao, periodo), entregas: base.entregas, devolucoes: base.devolucoes };
        }),
      )
    ).filter((x): x is Referencia => !!x);
    return NextResponse.json({ referencias });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : 'Erro ao carregar as referências.' }, { status: 500 });
  }
}
