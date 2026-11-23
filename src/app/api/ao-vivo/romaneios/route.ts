import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** NF de reentrega saindo no dia: já voltou antes e está num romaneio do dia. */
export interface ReentregaSaindo {
  nf: string;
  idCarga: string;
  /** Nº desta tentativa (devoluções anteriores + 1). */
  tentativa: number;
  cliente: string;
  ultimaData: string;
  ultimoMotivo: string;
  rotaAnterior: string;
}

export interface RomaneiosDoDia {
  /** Última gravação de romaneios do dia (robô do Fusion às 06:23, 10:13 e 22:43). null = nenhum romaneio ainda. */
  lidoEm: string | null;
  /** NFs de cada romaneio (ID de carga), na ordem da rota. */
  nfs: Record<string, string[]>;
  reentregas: ReentregaSaindo[];
}

/**
 * Item 68: romaneios do Fusion do dia para o Ao vivo. ?data=AAAA-MM-DD (padrão: hoje).
 * Os romaneios chegam pelo robô (06:23, 10:13 e 22:43); rota criada depois das 10:13 só tem NFs à noite.
 */
export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return Response.json({ erro: 'Não autorizado.' }, { status: 401 });
  const pedida = new URL(req.url).searchParams.get('data') ?? '';
  const data = /^\d{4}-\d{2}-\d{2}$/.test(pedida)
    ? pedida
    : new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const sb = await supabaseServidor();

  // Paginado: o Supabase devolve no máximo 1.000 linhas por consulta.
  const ped: { id_carga: string; nf: string; ordem: number | null; atualizado_em: string }[] = [];
  for (let de = 0; ; de += 1000) {
    const { data: pag, error } = await sb.from('pedidos').select('id_carga,nf,ordem,atualizado_em').eq('data', data).order('ordem').order('id').range(de, de + 999);
    if (error) return Response.json({ erro: error.message }, { status: 500 });
    ped.push(...(pag ?? []));
    if ((pag ?? []).length < 1000) break;
  }
  const nfs: Record<string, string[]> = {};
  let lidoEm: string | null = null;
  for (const p of ped ?? []) {
    const l = (nfs[p.id_carga] ??= []);
    if (!l.includes(p.nf)) l.push(p.nf);
    if (!lidoEm || p.atualizado_em > lidoEm) lidoEm = p.atualizado_em;
  }

  // Reentregas: NFs do dia com devolução ANTERIOR ao dia (cancelada não sai de novo; se sair, aparece igual).
  const todas = [...new Set((ped ?? []).map((p) => p.nf))];
  const devs: { nf: string; data: string; motivo: string | null; cliente: string | null; rota: string | null; tratativa: string | null }[] = [];
  for (let i = 0; i < todas.length; i += 200) {
    const { data: d, error: e } = await sb
      .from('devolucoes')
      .select('nf,data,motivo,cliente,rota,tratativa')
      .in('nf', todas.slice(i, i + 200))
      .lt('data', data)
      .limit(5000);
    if (e) return Response.json({ erro: e.message }, { status: 500 });
    devs.push(...(d ?? []));
  }
  const porNF = new Map<string, typeof devs>();
  for (const x of devs) porNF.set(x.nf, [...(porNF.get(x.nf) ?? []), x]);
  const cargaDaNF = new Map((ped ?? []).map((p) => [p.nf, p.id_carga]));
  const reentregas: ReentregaSaindo[] = [...porNF.entries()]
    .map(([nf, l]) => {
      const ult = [...l].sort((a, b) => a.data.localeCompare(b.data)).at(-1)!;
      return {
        nf,
        idCarga: cargaDaNF.get(nf) ?? '',
        tentativa: new Set(l.map((x) => x.data)).size + 1,
        cliente: ult.cliente ?? '',
        ultimaData: ult.data,
        ultimoMotivo: ult.motivo ?? '',
        rotaAnterior: ult.rota ?? '',
      };
    })
    .sort((a, b) => b.tentativa - a.tentativa || a.idCarga.localeCompare(b.idCarga));

  const corpo: RomaneiosDoDia = { lidoEm, nfs, reentregas };
  return Response.json(corpo, { headers: { 'Cache-Control': 'no-store' } });
}
