import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * NFs do romaneio de cada operação (tabela `pedidos`, Fusion DMS), para os pop-ups (item 45).
 * ?ops=AAAA-MM-DD|ID,AAAA-MM-DD|ID (até 200). Devolve { "data|id": ["nf", ...] }, na ordem da rota.
 */
export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return Response.json({ erro: 'Não autorizado.' }, { status: 401 });
  const ops = (new URL(req.url).searchParams.get('ops') ?? '')
    .split(',')
    .filter((x) => /^\d{4}-\d{2}-\d{2}\|[\w-]+$/.test(x))
    .slice(0, 200);
  if (!ops.length) return Response.json({});
  const sb = await supabaseServidor();
  const ids = [...new Set(ops.map((x) => x.split('|')[1]))];
  // Paginado: o Supabase devolve no máximo 1.000 linhas por consulta (um mês de operações passa disso).
  const data: { data: string; id_carga: string; nf: string; ordem: number | null }[] = [];
  for (let de = 0; ; de += 1000) {
    const { data: pag, error } = await sb.from('pedidos').select('data,id_carga,nf,ordem').in('id_carga', ids).order('ordem').order('id').range(de, de + 999);
    if (error) return Response.json({ erro: error.message }, { status: 500 });
    data.push(...(pag ?? []));
    if ((pag ?? []).length < 1000) break;
  }
  const pedidas = new Set(ops);
  const r: Record<string, string[]> = {};
  for (const p of data) {
    const k = `${p.data}|${p.id_carga}`;
    if (!pedidas.has(k)) continue;
    (r[k] ??= []).includes(p.nf) || r[k].push(p.nf);
  }
  return Response.json(r, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
