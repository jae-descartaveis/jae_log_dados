import type { SupabaseClient } from '@supabase/supabase-js';
import { carregarCustosTransportadoras } from '@/lib/monitoramento/dados/transportadoras-carga';
import { compilarCusto } from '@/lib/monitoramento/regras/custo-transportadora';

/**
 * Compilação dos romaneios antigos (migração 0055; docs/monitoramento/TRANSPORTADORAS.md, "Consumo de dados").
 * Romaneio com mais de parametros_frete.dias_detalhe dias (padrão 60) passa a guardar só o resultado: partes do
 * valor (base, km extra, ajudantes cobrados, Conecta) e os nomes dos ajudantes num texto curto. Saem o texto
 * bruto da equipe (campos_equipe, equipe) e o histórico de leituras do custo (custos_romaneio_leituras).
 * Ficam o valor que vale (custos_romaneio.custo) e os campos do relatório (Carga ERP, peso, valor, km).
 * Roda junto da captura de 15 min (fusion-romaneios.ts --novos) ou sozinho (--compilar).
 */
export async function compilarTransportadoras(sb: SupabaseClient, hoje = new Date()) {
  const pa = await sb.from('parametros_frete').select('dias_detalhe').maybeSingle();
  if (pa.error || !pa.data?.dias_detalhe) return { compilados: 0, leiturasApagadas: 0, corte: null as string | null };
  const corteD = new Date(hoje);
  corteD.setUTCDate(corteD.getUTCDate() - Number(pa.data.dias_detalhe));
  const corte = corteD.toISOString().slice(0, 10); // compila o que tem data < corte
  const vespera = new Date(Date.parse(`${corte}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

  let compilados = 0;
  const { data: prim, error } = await sb.from('romaneios_fusion').select('data').is('compilado_em', null).lt('data', corte).order('data').limit(1).maybeSingle();
  if (error) throw new Error(`Erro ao procurar romaneios para compilar: ${error.message}`);
  if (prim) {
    const dados = await carregarCustosTransportadoras(sb, { de: prim.data, ate: vespera });
    if (!dados.disponivel) return { compilados: 0, leiturasApagadas: 0, corte };
    const agora = new Date().toISOString();
    const linhas = dados.linhas
      .filter((l) => !l.compilado)
      .map((l) => ({ data: l.data, id_carga: l.idCarga, ...compilarCusto(l), compilado_em: agora, campos_equipe: {}, equipe: [] }));
    for (let i = 0; i < linhas.length; i += 200) {
      const { error: e } = await sb.from('romaneios_fusion').upsert(linhas.slice(i, i + 200), { onConflict: 'data,id_carga' });
      if (e) throw new Error(`Erro ao compilar romaneios: ${e.message}`);
    }
    compilados = linhas.length;
  }
  const { count, error: eL } = await sb.from('custos_romaneio_leituras').delete({ count: 'exact' }).lt('data', corte);
  if (eL) throw new Error(`Erro ao apagar leituras antigas: ${eL.message}`);
  return { compilados, leiturasApagadas: count ?? 0, corte };
}
