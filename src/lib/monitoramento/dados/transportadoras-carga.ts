import type { SupabaseClient } from '@supabase/supabase-js';
import { calcularCusto, custoCompilado, type CustoCompiladoBanco, type CustoRomaneio, type TabelaFrete } from '@/lib/monitoramento/regras/custo-transportadora';
import { APELIDOS, normalizar } from '@/lib/monitoramento/regras/transportadora';
import type { Intervalo } from './comparativo';

/**
 * Custo por transportadora de cada romaneio do intervalo (docs/monitoramento/TRANSPORTADORAS.md):
 * cabeçalho do Fusion (romaneios_fusion) + leituras do custo (custos_romaneio) + ajudantes da planilha
 * diária (entregas). Vale a primeira leitura do Fusion; a tabela (migração 0053) explica o valor.
 * Consumo de dados: lê só o intervalo consultado. Romaneio compilado (mais antigo que dias_detalhe, migração
 * 0055) já vem com as partes do valor; os demais são recalculados a partir do texto do Fusion.
 * Sem 'server-only' porque o robô (compilação) também usa; as páginas importam por transportadoras.ts.
 */

export interface DadosTransportadoras {
  linhas: CustoRomaneio[];
  /** false = tabela de valores ainda não está no banco (migração 0053 não aplicada). */
  disponivel: boolean;
  /** Valores ainda não confirmados (aparecem no rodapé do relatório). */
  aConfirmar: string[];
  /** Nome completo (razão social) por nome simplificado, para o cabeçalho do relatório (migração 0056). */
  nomesCompletos: Record<string, string>;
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

/** As colunas da migração 0055 já existem? (uma vez por processo; antes dela o relatório segue sem os campos novos.) */
let com0055Cache = false;
async function tem0055(sb: SupabaseClient) {
  if (!com0055Cache) com0055Cache = !(await sb.from('romaneios_fusion').select('carga_erp').limit(1)).error;
  return com0055Cache;
}

export async function carregarCustosTransportadoras(sb: SupabaseClient, intervalo: Intervalo, planilha?: PlanilhaRomaneio[]): Promise<DadosTransportadoras> {
  const t = await carregarTabelaFrete(sb);
  if (!t) return { linhas: [], disponivel: false, aConfirmar: [], nomesCompletos: {} };

  type R = {
    data: string;
    id_carga: string;
    veiculo_descricao: string | null;
    placa: string | null;
    tipo_veiculo: string | null;
    transportadora: string | null;
    campos_equipe: Record<string, string> | null;
    km: number | null;
    destino: string | null;
    data_termino: string | null;
  } & Partial<CustoCompiladoBanco> & { carga_erp?: string | null; peso?: number | null; valor_carga?: number | null; qtd_entregas?: number | null; compilado_em?: string | null };
  const colunas = 'data,id_carga,veiculo_descricao,placa,tipo_veiculo,transportadora,campos_equipe,km,destino,data_termino';
  const colunas0055 = ',carga_erp,peso,valor_carga,qtd_entregas,compilado_em,preco_padrao,custo_base,custo_km_extra,ajudantes_cobrados,valor_ajudantes,valor_conecta,ajudantes_nomes';
  const com0055 = await tem0055(sb);
  type C = { data: string; id_carga: string; custo: number | null; custo_ultimo: number | null; lido_em: string | null };
  const [rom, custos, pl] = await Promise.all([
    paginado<R>(
      (de) =>
        sb
          .from('romaneios_fusion')
          .select(colunas + (com0055 ? colunas0055 : ''))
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
    planilha ? Promise.resolve(planilha) : planilhaDoIntervalo(sb, intervalo),
  ]);
  // Transportadoras conhecidas: tabela de valores, apelidos e as do próprio intervalo (sem ler o histórico).
  const conhecidas = new Set([...rom.map((r) => r.transportadora).filter((x): x is string => !!x), ...Object.keys(APELIDOS), ...t.tabela.transportadoras.keys()]);
  const custo = new Map(custos.map((c) => [`${c.data}|${c.id_carga}`, c]));
  const plan = new Map<string, PlanilhaRomaneio>();
  for (const p of pl) if (!plan.has(`${p.data}|${p.idCarga}`)) plan.set(`${p.data}|${p.idCarga}`, p);

  const linhas = rom.map((r): CustoRomaneio => {
    const c = custo.get(`${r.data}|${r.id_carga}`);
    const p = plan.get(`${r.data}|${r.id_carga}`);
    const primeiro = c?.custo == null ? null : Number(c.custo);
    const ultimo = c?.custo_ultimo == null ? primeiro : Number(c.custo_ultimo);
    const extras = {
      placa: r.placa,
      cargaErp: r.carga_erp ?? null,
      peso: r.peso == null ? null : Number(r.peso),
      valorCarga: r.valor_carga == null ? null : Number(r.valor_carga),
      entregas: r.qtd_entregas ?? null,
    };
    if (r.compilado_em) {
      const taxa = r.transportadora ? (t.tabela.transportadoras.get(r.transportadora)?.taxaAjudante ?? null) : null;
      return { ...custoCompilado({ ...(r as R & CustoCompiladoBanco), km: r.km === null ? null : Number(r.km) }, primeiro, ultimo, taxa, p?.rota), ...extras };
    }
    const calc = calcularCusto(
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
    return { ...calc, ...extras };
  });
  // Antes da migração 0056 a coluna não existe: segue só com o nome simplificado.
  const nc = await sb.from('transportadoras').select('nome,nome_completo');
  const nomesCompletos: Record<string, string> = {};
  for (const x of nc.error ? [] : (nc.data ?? [])) if (x.nome_completo) nomesCompletos[x.nome as string] = x.nome_completo as string;
  return { linhas, disponivel: true, aConfirmar: t.aConfirmar, nomesCompletos };
}
