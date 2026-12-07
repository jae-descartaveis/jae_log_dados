import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ALMOXARIFADO_SIG, sessaoSig, sigConfigurado } from '@/lib/comum/sig2000';
import type { ProdutoSig } from './picking';

/**
 * Dados do produto para o Picking (07/12/2026): descrição, estoque no AMC e último recebimento.
 *  - produtoAoVivo: direto do SIG2000 (2 consultas), usado ao digitar o código na tela.
 *  - produtosDoBanco: das tabelas cp_ que a coleta do Compras atualiza 2 vezes ao dia, usado na lista (centenas de
 *    códigos de uma vez, sem nenhuma consulta ao SIG).
 */

const num = (v: unknown) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const dataSig = (v: unknown) => {
  const m = String(v ?? '').match(/^(\d{2})-(\d{2})-(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

/** Do SIG2000, na hora. null = código não existe no SIG (empresa 1). Lança erro se o SIG não responder. */
export async function produtoAoVivo(codigo: string): Promise<ProdutoSig | null> {
  const sig = await sessaoSig();
  const [cad, est] = await Promise.all([sig.consultar('produtos_consultar', { reduzi: codigo }), sig.consultar('produtos_estoques', { reduzi: codigo, almoxarifado: ALMOXARIFADO_SIG })]);
  const p = cad.find((x) => String(x.PRO_REDUZI ?? '').trim() === codigo) ?? cad[0];
  if (!p) return null;
  const e = est[0];
  return {
    codigo,
    descricao: String(p.PRO_DESC ?? '').trim(),
    // Sem linha de estoque no AMC: saldo zero.
    estoque: e ? num(e.SALDO_FISICO) : 0,
    unidade: e?.UNIDVENDA ? String(e.UNIDVENDA).trim() : null,
    ultimaEntrada: dataSig(p.ULT_DAT),
    ultimaEntradaQtd: num(p.ULT_QTD),
  };
}

/** Da coleta do Compras (cp_produtos + estoque do último dia coletado). Usar com a chave secreta. */
export async function produtosDoBanco(sb: SupabaseClient, codigos: string[]): Promise<Map<string, ProdutoSig>> {
  const lista = [...new Set(codigos)];
  const saida = new Map<string, ProdutoSig>();
  if (!lista.length) return saida;
  const { data: dia } = await sb.from('cp_estoque').select('data').order('data', { ascending: false }).limit(1).maybeSingle();
  for (let i = 0; i < lista.length; i += 200) {
    const parte = lista.slice(i, i + 200);
    const [prod, est] = await Promise.all([
      sb.from('cp_produtos').select('codigo,descricao,unidade,ultima_entrada,ultima_entrada_qtd').in('codigo', parte),
      dia ? sb.from('cp_estoque').select('codigo,estoque').eq('data', dia.data).in('codigo', parte) : Promise.resolve({ data: [], error: null }),
    ]);
    if (prod.error) throw new Error(prod.error.message);
    if (est.error) throw new Error(est.error.message);
    const estoque = new Map((est.data ?? []).map((e) => [String(e.codigo), Number(e.estoque)]));
    for (const p of prod.data ?? [])
      saida.set(String(p.codigo), {
        codigo: String(p.codigo),
        descricao: String(p.descricao ?? '').trim(),
        estoque: estoque.get(String(p.codigo)) ?? (dia ? 0 : null),
        unidade: p.unidade ?? null,
        ultimaEntrada: p.ultima_entrada ?? null,
        ultimaEntradaQtd: p.ultima_entrada_qtd === null ? null : Number(p.ultima_entrada_qtd),
      });
  }
  return saida;
}

/** Ao vivo quando o SIG está configurado e responde; senão, o retrato do banco. */
export async function produto(sb: SupabaseClient, codigo: string): Promise<{ produto: ProdutoSig | null; fonte: 'sig' | 'banco'; aviso: string }> {
  if (sigConfigurado()) {
    try {
      return { produto: await produtoAoVivo(codigo), fonte: 'sig', aviso: '' };
    } catch (e) {
      const p = (await produtosDoBanco(sb, [codigo])).get(codigo) ?? null;
      return { produto: p, fonte: 'banco', aviso: `SIG2000 não respondeu (${e instanceof Error ? e.message : e}); dados da última coleta.` };
    }
  }
  return { produto: (await produtosDoBanco(sb, [codigo])).get(codigo) ?? null, fonte: 'banco', aviso: 'SIG2000 não configurado; dados da última coleta.' };
}
