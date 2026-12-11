import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { calcularCusto, type CustoRomaneio, type TabelaFrete } from '@/lib/monitoramento/regras/custo-transportadora';
import { APELIDOS, normalizar } from '@/lib/monitoramento/regras/transportadora';
import type { Intervalo } from './comparativo';

/**
 * Custo por transportadora de cada romaneio do intervalo (docs/monitoramento/TRANSPORTADORAS.md):
 * cabeçalho do Fusion (romaneios_fusion) + leituras do custo (custos_romaneio) + ajudantes da planilha
 * diária (entregas). Vale a primeira leitura do Fusion; a tabela (migração 0053) explica o valor.
 */

export interface DadosTransportadoras {
  linhas: CustoRomaneio[];
  /** false = tabela de valores ainda não está no banco (migração 0053 não aplicada). */
  disponivel: boolean;
  /** Valores ainda não confirmados (aparecem no rodapé do relatório). */
  aConfirmar: string[];
}

export interface PlanilhaRomaneio {
  data: string;
  idCarga: string;
  rota: string;
  ajudantes: { nome: string; vinculo: string | null }[];
}

async function paginado<T>(consulta: (de: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, oque: string): Promise<T[]> {
  const saida: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta(de);
    if (error) throw new Error(`Erro ao ler ${oque}: ${error.message}`);
    const l = (data ?? []) as T[];
    saida.push(...l);
    if (l.length < 1000) return saida;
  }
}

export async function carregarTabelaFrete(sb: SupabaseClient): Promise<{ tabela: TabelaFrete; aConfirmar: string[] } | null> {
  const [tr, ve, pa] = await Promise.all([
    sb.from('transportadoras').select('nome,taxa_ajudante,cobra_km,confirmado,observacao'),
    sb.from('tarifas_veiculo').select('tipo,valor_base,confirmado,observacao'),
    sb.from('parametros_frete').select('*').maybeSingle(),
  ]);
  if (tr.error || ve.error || pa.error || !pa.data) return null;
  const aConfirmar: string[] = [];
  const transportadoras: TabelaFrete['transportadoras'] = new Map();
  for (const t of tr.data ?? []) {
    transportadoras.set(t.nome, { taxaAjudante: t.taxa_ajudante === null ? null : Number(t.taxa_ajudante), cobraKm: t.cobra_km, confirmado: t.confirmado });
    if (!t.confirmado) aConfirmar.push(`${t.nome}: ${t.observacao ?? 'valores a confirmar'}`);
  }
  const veiculos: TabelaFrete['veiculos'] = new Map();
  for (const v of ve.data ?? []) {
    veiculos.set(normalizar(v.tipo), { valorBase: Number(v.valor_base), confirmado: v.confirmado });
    if (!v.confirmado) aConfirmar.push(`${v.tipo} (R$ ${Number(v.valor_base).toFixed(2).replace('.', ',')}): ${v.observacao ?? 'valor a confirmar'}`);
  }
  const p = pa.data;
  if (!p.km_confirmado) aConfirmar.push(`Km excedente: R$ ${Number(p.valor_km).toFixed(2).replace('.', ',')} por km acima de ${Number(p.km_franquia)} km.`);
  return {
    tabela: {
      transportadoras,
      veiculos,
      kmFranquia: Number(p.km_franquia),
      valorKm: Number(p.valor_km),
      kmConfirmado: p.km_confirmado,
      valorAjudanteConecta: Number(p.valor_ajudante_conecta),
    },
    aConfirmar,
  };
}

/** Ajudantes da planilha diária por romaneio (quando a página não tem as entregas carregadas). */
async function planilhaDoIntervalo(sb: SupabaseClient, intervalo: Intervalo): Promise<PlanilhaRomaneio[]> {
  type L = { data: string; id_carga: string; rota: string; ajudante: string | null; ajudante_transportadora: string | null; ajudante2: string | null; ajudante2_transportadora: string | null };
  const l = await paginado<L>(
    (de) =>
      sb
        .from('entregas')
        .select('data,id_carga,rota,ajudante,ajudante_transportadora,ajudante2,ajudante2_transportadora')
        .gte('data', intervalo.de)
        .lte('data', intervalo.ate)
        .order('data')
        .order('id')
        .range(de, de + 999),
    'a planilha diária',
  );
  return l.map((e) => ({
    data: e.data,
    idCarga: e.id_carga,
    rota: e.rota,
    ajudantes: [
      { nome: e.ajudante ?? '', vinculo: e.ajudante_transportadora },
      { nome: e.ajudante2 ?? '', vinculo: e.ajudante2_transportadora },
    ],
  }));
}

export async function carregarCustosTransportadoras(sb: SupabaseClient, intervalo: Intervalo, planilha?: PlanilhaRomaneio[]): Promise<DadosTransportadoras> {
  const t = await carregarTabelaFrete(sb);
  if (!t) return { linhas: [], disponivel: false, aConfirmar: [] };

  type R = { data: string; id_carga: string; veiculo_descricao: string | null; tipo_veiculo: string | null; campos_equipe: Record<string, string> | null; km: number | null; destino: string | null; data_termino: string | null };
  type C = { data: string; id_carga: string; custo: number | null; custo_ultimo: number | null; lido_em: string | null };
  const [rom, custos, conhecidasL, pl] = await Promise.all([
    paginado<R>(
      (de) =>
        sb
          .from('romaneios_fusion')
          .select('data,id_carga,veiculo_descricao,tipo_veiculo,campos_equipe,km,destino,data_termino')
          .gte('data', intervalo.de)
          .lte('data', intervalo.ate)
          .order('data')
          .order('id_carga')
          .range(de, de + 999),
      'os romaneios do Fusion',
    ),
    paginado<C>(
      (de) =>
        sb
          .from('custos_romaneio')
          .select('data,id_carga,custo,custo_ultimo,lido_em')
          .gte('data', intervalo.de)
          .lte('data', intervalo.ate)
          .order('data')
          .order('id_carga')
          .range(de, de + 999),
      'os custos dos romaneios',
    ),
    paginado<{ transportadora: string }>(
      (de) => sb.from('romaneios_fusion').select('transportadora').eq('transportadora_sem_colchete', false).not('transportadora', 'is', null).order('data').range(de, de + 999),
      'as transportadoras',
    ),
    planilha ? Promise.resolve(planilha) : planilhaDoIntervalo(sb, intervalo),
  ]);
  const conhecidas = new Set([...conhecidasL.map((x) => x.transportadora), ...Object.keys(APELIDOS), ...t.tabela.transportadoras.keys()]);
  const custo = new Map(custos.map((c) => [`${c.data}|${c.id_carga}`, c]));
  const plan = new Map<string, PlanilhaRomaneio>();
  for (const p of pl) if (!plan.has(`${p.data}|${p.idCarga}`)) plan.set(`${p.data}|${p.idCarga}`, p);

  const linhas = rom.map((r) => {
    const c = custo.get(`${r.data}|${r.id_carga}`);
    const p = plan.get(`${r.data}|${r.id_carga}`);
    return calcularCusto(
      {
        data: r.data,
        idCarga: r.id_carga,
        cabecalho: { veiculoDescricao: r.veiculo_descricao, tipoVeiculo: r.tipo_veiculo, campos: r.campos_equipe ?? {} },
        km: r.km === null ? null : Number(r.km),
        destino: r.destino,
        planilha: p?.ajudantes ?? [],
        rota: p?.rota,
        fusionPrimeiro: c?.custo == null ? null : Number(c.custo),
        fusionUltimo: c?.custo_ultimo == null ? (c?.custo == null ? null : Number(c.custo)) : Number(c.custo_ultimo),
        lidoEm: c?.lido_em ?? null,
        termino: r.data_termino,
      },
      t.tabela,
      conhecidas,
    );
  });
  return { linhas, disponivel: true, aConfirmar: t.aConfirmar };
}
