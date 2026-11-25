import { hojeSaoPaulo } from '@/lib/monitoramento/google/planilha-diaria';
import { lerValesDoDia } from '@/lib/monitoramento/google/planilha-vales';
import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Vales do dia lidos agora da planilha "VALES (ACOMPANHAMENTO)" (nada é gravado). ?data=AAAA-MM-DD. */
export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return Response.json({ erro: 'Não autorizado.' }, { status: 401 });
  const url = new URL(req.url);
  const pedida = url.searchParams.get('data');
  const data = pedida && /^\d{4}-\d{2}-\d{2}$/.test(pedida) ? pedida : hojeSaoPaulo();
  const r = await lerValesDoDia(data, url.searchParams.get('forcar') === '1');
  // Ida de cada vale (regra 55): dias anteriores em que o mesmo código já saiu (banco, gravado no corte).
  const codigos = [...new Set(r.vales.map((v) => v.codigo).filter((c) => c !== 'SEM CÓDIGO'))];
  if (!codigos.length) return Response.json(r, { headers: { 'Cache-Control': 'no-store' } });
  const sb = await supabaseServidor();
  const dias = new Map<string, Set<string>>();
  for (let i = 0; i < codigos.length; i += 200) {
    const { data: ant } = await sb.from('vales').select('codigo,data').in('codigo', codigos.slice(i, i + 200)).lt('data', data).limit(1000);
    for (const x of ant ?? []) dias.set(x.codigo, (dias.get(x.codigo) ?? new Set()).add(x.data));
  }
  const vales = r.vales.map((v) => ({ ...v, idasAnteriores: dias.get(v.codigo)?.size ?? 0 }));
  return Response.json({ ...r, vales }, { headers: { 'Cache-Control': 'no-store' } });
}
