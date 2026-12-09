import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hojeSP, somarDias } from '../agendamento/regras';
import { todas } from '../compras/calculo';
import {
  PARAMETROS_PADRAO,
  categoriaPorDias,
  fmtEnd,
  type AlertaAereo,
  type AlertaPicking,
  type CapacidadeProduto,
  type Curva,
  type DetalheProduto,
  type EnderecoWms,
  type ItemConsulta,
  type ParametrosPicking,
  type PosicaoAereo,
} from './consolidado';
import type { Galpao } from './picking';
import { produto as produtoSigAoVivo } from './produtoSig';

/**
 * Leitura do Estoque consolidado (09/12/2026): junta, do banco, o que a coleta do Compras guarda do SIG2000
 * (cp_produtos, cp_estoque, cp_vendas_mes, cp_vendas_dia, cp_feriados), a última leitura do WMS (est_wms_posicoes,
 * que o robô atualiza de hora em hora) e o Picking do sistema (est_picking). Nada é lido do WMS aqui. Regras em
 * consolidado.ts. A base fica 5 minutos na memória do servidor (abrir o detalhe de um produto não relê tudo).
 */

// ---------- Parâmetros do picking (migração 0048) ----------

/** Tabela que ainda não existe no banco (migração não rodou): a tela usa os valores padrão em vez de quebrar. */
const semTabela = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message ?? ''));

export async function lerParametros(sb: SupabaseClient): Promise<ParametrosPicking & { semMigracao?: boolean }> {
  const { data, error } = await sb.from('est_parametros').select('dias_a,dias_b,dias_c,faixa_alerta,faixa_critica,atualizado_em,usuario_nome').eq('id', 1).maybeSingle();
  if (semTabela(error)) return { ...PARAMETROS_PADRAO, semMigracao: true };
  if (error) throw new Error(`est_parametros: ${error.message}`);
  if (!data) return PARAMETROS_PADRAO;
  return {
    dias: { A: Number(data.dias_a), B: Number(data.dias_b), C: Number(data.dias_c) },
    faixaAlerta: Number(data.faixa_alerta),
    faixaCritica: Number(data.faixa_critica),
    atualizadoEm: data.atualizado_em as string,
    usuarioNome: (data.usuario_nome as string) ?? '',
  };
}

export async function gravarParametros(sb: SupabaseClient, p: Pick<ParametrosPicking, 'dias' | 'faixaAlerta' | 'faixaCritica'>, usuarioNome: string) {
  const { error } = await sb.from('est_parametros').upsert({
    id: 1,
    dias_a: p.dias.A,
    dias_b: p.dias.B,
    dias_c: p.dias.C,
    faixa_alerta: p.faixaAlerta,
    faixa_critica: p.faixaCritica,
    atualizado_em: new Date().toISOString(),
    usuario_nome: usuarioNome,
  });
  if (semTabela(error)) throw new Error('Falta rodar a migração 0048 (parâmetros do picking) no banco.');
  if (error) throw new Error(error.message);
}

/** Capacidades definidas à mão, por código. */
export async function lerCapacidades(sb: SupabaseClient): Promise<Map<string, { capacidade: number; atualizadoEm: string; usuarioNome: string }>> {
  const { data, error } = await sb.from('est_capacidade_picking').select('codigo,capacidade,atualizado_em,usuario_nome').limit(10_000);
  if (semTabela(error)) return new Map();
  if (error) throw new Error(`est_capacidade_picking: ${error.message}`);
  return new Map((data ?? []).map((x) => [x.codigo as string, { capacidade: Number(x.capacidade), atualizadoEm: x.atualizado_em as string, usuarioNome: (x.usuario_nome as string) ?? '' }]));
}

/** Lista para a tela de parâmetros, com a descrição do SIG. */
export async function listarCapacidades(sb: SupabaseClient): Promise<CapacidadeProduto[]> {
  const [caps, b] = await Promise.all([lerCapacidades(sb), carregarBase(sb)]);
  return [...caps]
    .map(([codigo, c]) => ({ codigo, descricao: b.produtos.get(codigo)?.descricao || codigo, ...c }))
    .sort((x, y) => x.codigo.localeCompare(y.codigo));
}

/** Define (capacidade > 0) ou tira (null) a capacidade do picking de um produto. */
export async function gravarCapacidade(sb: SupabaseClient, codigo: string, capacidade: number | null, usuarioNome: string) {
  const q =
    capacidade === null
      ? sb.from('est_capacidade_picking').delete().eq('codigo', codigo)
      : sb.from('est_capacidade_picking').upsert({ codigo, capacidade, atualizado_em: new Date().toISOString(), usuario_nome: usuarioNome });
  const { error } = await q;
  if (semTabela(error)) throw new Error('Falta rodar a migração 0048 (parâmetros do picking) no banco.');
  if (error) throw new Error(error.message);
}

const mesDe = (iso: string, n: number) => {
  const d = new Date(`${iso.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
/** Feriados do Rio que o SIG não traz (os mesmos do Compras). */
const FERIADOS_RJ = ['01-20', '04-23'];

interface Giro {
  media: number;
  curva: Curva;
  /** Quantidade vendida em cada um dos 7 meses (6 fechados + o atual até ontem). */
  vendas: number[];
}

export interface BaseEstoque {
  hoje: string;
  meses: string[];
  produtos: Map<string, { descricao: string; unidade: string | null }>;
  /** Saldo do AMC no último dia coletado; vazio se não houver coleta. */
  estoque: Map<string, number>;
  temEstoque: boolean;
  giro: Map<string, Giro>;
  picking: { galpao: Galpao; rua: number; predio: number; nivel: number; apto: number; codigo: string | null }[];
  wms: EnderecoWms[];
  lidoEm: Record<string, string>;
}

let cache: { em: number; base: BaseEstoque } | null = null;
const VALIDADE_CACHE_MS = 5 * 60 * 1000;

export async function carregarBase(sb: SupabaseClient, forcar = false): Promise<BaseEstoque> {
  if (!forcar && cache && Date.now() - cache.em < VALIDADE_CACHE_MS) return cache.base;
  const hoje = hojeSP();
  const ontem = somarDias(hoje, -1);
  const meses = Array.from({ length: 7 }, (_, i) => mesDe(hoje, i - 6));
  const { data: dia, error: eDia } = await sb.from('cp_estoque').select('data').order('data', { ascending: false }).limit(1).maybeSingle();
  if (eDia) throw new Error(`cp_estoque: ${eDia.message}`);

  const [produtos, estoque, vendasMes, vendasHoje, feriados, picking, wms, mapas] = await Promise.all([
    todas<{ codigo: string; descricao: string; unidade: string | null }>(sb, 'cp_produtos', 'codigo,descricao,unidade'),
    dia ? todas<{ codigo: string; estoque: number }>(sb, 'cp_estoque', 'codigo,estoque', (q) => q.eq('data', dia.data)) : Promise.resolve([]),
    todas<{ mes: string; codigo: string; quantidade: number; valor: number }>(sb, 'cp_vendas_mes', 'mes,codigo,quantidade,valor', (q) => q.gte('mes', meses[0])),
    todas<{ codigo: string; quantidade: number }>(sb, 'cp_vendas_dia', 'codigo,quantidade', (q) => q.gte('data', hoje)),
    todas<{ data: string }>(sb, 'cp_feriados', 'data'),
    todas<{ galpao: number; rua: number; predio: number; nivel: number; apto: number; codigo: string | null }>(sb, 'est_picking', 'galpao,rua,predio,nivel,apto,codigo'),
    todas<{ galpao: number; rua: number; predio: number; nivel: number; apto: number; codigo: string; saldo: number; empenho: number; um: string | null }>(
      sb,
      'est_wms_posicoes',
      'galpao,rua,predio,nivel,apto,codigo,saldo,empenho,um',
    ),
    sb.from('est_wms_mapas').select('galpao,lido_em'),
  ]);

  // Média diária e curva, como no Compras (lib/compras/calculo.ts), mas por código.
  const fer = new Set(feriados.map((f) => f.data));
  const util = (iso: string) => {
    const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
    return dow !== 0 && dow !== 6 && !fer.has(iso) && !FERIADOS_RJ.includes(iso.slice(5));
  };
  let diasUteis = 0;
  for (let d = meses[3]; d <= ontem; d = somarDias(d, 1)) if (util(d)) diasUteis++;
  const iMes = new Map(meses.map((m, i) => [m, i]));
  const vend = new Map<string, number[]>();
  const valor = new Map<string, number>();
  for (const v of vendasMes) {
    const i = iMes.get(v.mes);
    if (i === undefined) continue;
    const l = vend.get(v.codigo) ?? Array(7).fill(0);
    l[i] += Number(v.quantidade);
    vend.set(v.codigo, l);
    valor.set(v.codigo, (valor.get(v.codigo) ?? 0) + Number(v.valor));
  }
  for (const v of vendasHoje) {
    const l = vend.get(v.codigo);
    if (l) l[6] = Math.max(0, l[6] - Number(v.quantidade));
  }
  const giro = new Map<string, Giro>();
  const totalValor = [...valor.values()].reduce((t, x) => t + Math.max(0, x), 0);
  let acum = 0;
  for (const [codigo, v] of [...valor].sort((a, b) => b[1] - a[1])) {
    const curva: Curva = v <= 0 || totalValor <= 0 ? 'C' : acum / totalValor < 0.8 ? 'A' : acum / totalValor < 0.95 ? 'B' : 'C';
    acum += Math.max(0, v);
    const l = vend.get(codigo) ?? Array(7).fill(0);
    giro.set(codigo, { media: diasUteis > 0 ? (l[3] + l[4] + l[5] + l[6]) / diasUteis : 0, curva, vendas: l });
  }

  if (mapas.error) throw new Error(`est_wms_mapas: ${mapas.error.message}`);
  const est = new Map<string, number>();
  for (const e of estoque) est.set(e.codigo, (est.get(e.codigo) ?? 0) + Number(e.estoque));
  const base: BaseEstoque = {
    hoje,
    meses,
    produtos: new Map(produtos.map((p) => [p.codigo, { descricao: String(p.descricao ?? '').trim(), unidade: p.unidade ?? null }])),
    estoque: est,
    temEstoque: !!dia,
    giro,
    picking: picking.map((p) => ({ ...p, galpao: p.galpao as Galpao })),
    wms: wms.map((w) => ({
      galpao: w.galpao as Galpao,
      rua: w.rua,
      predio: w.predio,
      nivel: w.nivel,
      apto: w.apto,
      codigo: w.codigo,
      saldo: Number(w.saldo) || 0,
      empenho: Number(w.empenho) || 0,
      um: w.um ?? '',
    })),
    lidoEm: Object.fromEntries((mapas.data ?? []).map((m) => [String(m.galpao), m.lido_em as string])),
  };
  cache = { em: Date.now(), base };
  return base;
}

const giroDe = (b: BaseEstoque, codigo: string): Giro => b.giro.get(codigo) ?? { media: 0, curva: 'C', vendas: Array(7).fill(0) };
const descricaoDe = (b: BaseEstoque, codigo: string, wmsUm = '') => ({
  descricao: b.produtos.get(codigo)?.descricao || codigo,
  um: b.produtos.get(codigo)?.unidade || wmsUm,
});

/**
 * Picking abaixo de 75% (e de 50%) da capacidade de referência, por produto e galpão, com o saldo do aéreo do mesmo
 * galpão para repor. Saldo do picking = WMS no nível 0 do galpão (ver AlertaPicking).
 */
export function alertasPicking(
  b: BaseEstoque,
  par: ParametrosPicking = PARAMETROS_PADRAO,
  caps: Map<string, { capacidade: number }> = new Map(),
): AlertaPicking[] {
  const chao = new Map<string, EnderecoWms[]>(); // galpão|código -> linhas do nível 0
  const aereo = new Map<string, EnderecoWms[]>(); // galpão|código -> endereços do aéreo com saldo
  for (const w of b.wms) {
    const k = `${w.galpao}|${w.codigo}`;
    if (w.nivel === 0) chao.set(k, [...(chao.get(k) ?? []), w]);
    else if (w.saldo > 0) aereo.set(k, [...(aereo.get(k) ?? []), w]);
  }
  const posicoes = new Map<string, { galpao: Galpao; codigo: string; enderecos: string[] }>();
  for (const p of b.picking) {
    if (!p.codigo || !b.lidoEm[String(p.galpao)]) continue;
    const k = `${p.galpao}|${p.codigo}`;
    const x = posicoes.get(k) ?? { galpao: p.galpao, codigo: p.codigo, enderecos: [] };
    x.enderecos.push(fmtEnd(p));
    posicoes.set(k, x);
  }
  const saida: AlertaPicking[] = [];
  for (const [k, p] of posicoes) {
    const g = giroDe(b, p.codigo);
    const definida = caps.get(p.codigo)?.capacidade;
    const capacidade = definida ?? g.media * par.dias[g.curva];
    if (capacidade <= 0) continue;
    const doChao = chao.get(k) ?? [];
    const saldoPicking = Math.max(0, doChao.reduce((t, w) => t + w.saldo, 0));
    const percentual = (saldoPicking / capacidade) * 100;
    if (percentual >= par.faixaAlerta) continue;
    const doAereo = (aereo.get(k) ?? []).sort((x, y) => y.saldo - x.saldo);
    const d = descricaoDe(b, p.codigo, doChao[0]?.um ?? doAereo[0]?.um);
    saida.push({
      galpao: p.galpao,
      enderecos: p.enderecos.sort(),
      enderecosWmsFora: [...new Set(doChao.filter((w) => w.saldo > 0 && !p.enderecos.includes(fmtEnd(w))).map(fmtEnd))].sort(),
      codigo: p.codigo,
      descricao: d.descricao,
      um: d.um,
      saldoPicking,
      capacidade: Math.ceil(capacidade),
      percentual,
      faixa: percentual < par.faixaCritica ? 'critica' : 'alerta',
      capacidadeFonte: definida ? 'produto' : 'curva',
      curva: g.curva,
      media: g.media,
      saldoAereo: doAereo.reduce((t, x) => t + x.saldo, 0),
      enderecosAereo: doAereo.slice(0, 3).map(fmtEnd),
    });
  }
  return saida.sort((x, y) => x.percentual - y.percentual || x.galpao - y.galpao || x.enderecos[0].localeCompare(y.enderecos[0]));
}

/** Produtos com saldo no aéreo, por galpão, com os dias de estoque do pulmão nas faixas do Compras. */
export function alertasAereo(b: BaseEstoque): AlertaAereo[] {
  const grupos = new Map<string, { galpao: Galpao; codigo: string; saldo: number; enderecos: Set<string>; um: string }>();
  for (const w of b.wms) {
    if (w.nivel === 0 || w.saldo <= 0) continue;
    const k = `${w.galpao}|${w.codigo}`;
    const x = grupos.get(k) ?? { galpao: w.galpao, codigo: w.codigo, saldo: 0, enderecos: new Set<string>(), um: w.um };
    x.saldo += w.saldo;
    x.enderecos.add(fmtEnd(w));
    grupos.set(k, x);
  }
  const ordem = ['RUPTURA', 'CRÍTICO', 'ATENÇÃO', 'ESTOQUE OK', 'EXCESSO', 'SEM GIRO'];
  return [...grupos.values()]
    .map((x) => {
      const g = giroDe(b, x.codigo);
      const d = descricaoDe(b, x.codigo, x.um);
      return {
        galpao: x.galpao,
        codigo: x.codigo,
        descricao: d.descricao,
        um: d.um,
        saldoAereo: x.saldo,
        enderecos: x.enderecos.size,
        media: g.media,
        dias: g.media > 0 ? x.saldo / g.media : null,
        categoria: categoriaPorDias(x.saldo, g.media),
        estoqueSig: b.temEstoque ? (b.estoque.get(x.codigo) ?? 0) : null,
      };
    })
    .sort((x, y) => ordem.indexOf(x.categoria) - ordem.indexOf(y.categoria) || (x.dias ?? 1e9) - (y.dias ?? 1e9) || x.codigo.localeCompare(y.codigo));
}

/** Todos os produtos com saldo no SIG, no WMS ou com endereço de picking: a lista da Consulta. */
export function listaConsulta(b: BaseEstoque): ItemConsulta[] {
  const itens = new Map<string, ItemConsulta>();
  const item = (codigo: string) => {
    let x = itens.get(codigo);
    if (!x) {
      const g = giroDe(b, codigo);
      const p = b.produtos.get(codigo);
      const estoqueSig = b.temEstoque ? (b.estoque.get(codigo) ?? 0) : null;
      x = {
        codigo,
        descricao: p?.descricao || codigo,
        unidade: p?.unidade ?? null,
        estoqueSig,
        wmsPicking: 0,
        wmsAereo: 0,
        picking: [],
        aereoEnderecos: 0,
        media: g.media,
        curva: g.curva,
        dias: g.media > 0 && estoqueSig !== null ? estoqueSig / g.media : null,
        categoria: categoriaPorDias(estoqueSig ?? 0, g.media),
      };
      itens.set(codigo, x);
    }
    return x;
  };
  for (const [codigo, q] of b.estoque) if (q > 0) item(codigo);
  for (const p of b.picking) if (p.codigo) item(p.codigo).picking.push(`GP ${p.galpao} · ${fmtEnd(p)}`);
  for (const w of b.wms) {
    const x = item(w.codigo);
    if (w.nivel === 0) x.wmsPicking += w.saldo;
    else {
      x.wmsAereo += w.saldo;
      if (w.saldo > 0) x.aereoEnderecos++;
    }
  }
  return [...itens.values()].sort((x, y) => x.codigo.localeCompare(y.codigo));
}

/** Detalhe de um produto: SIG ao vivo (ou a última coleta), cadastro do Compras, giro, pedidos em aberto, Picking e WMS. */
export async function detalheProduto(sb: SupabaseClient, codigo: string): Promise<DetalheProduto> {
  const b = await carregarBase(sb);
  const [vivo, prod, cad, pend, par, caps] = await Promise.all([
    produtoSigAoVivo(sb, codigo),
    sb
      .from('cp_produtos')
      .select('grupo,subgrupo,status,tipo,custo_aquisicao,preco_unitario,cadastrado_em,ultima_venda')
      .eq('codigo', codigo)
      .maybeSingle(),
    sb.from('cp_cadastro').select('codigo_compras,comprador,familia,fornecedor,observacao').eq('codigo', codigo).maybeSingle(),
    sb.from('cp_pendentes').select('pedido,previsao,saldo').eq('codigo', codigo).gt('saldo', 0).order('previsao'),
    lerParametros(sb),
    lerCapacidades(sb),
  ]);
  for (const r of [prod, cad, pend]) if (r.error) throw new Error(r.error.message);
  const g = giroDe(b, codigo);
  const estoque = vivo.produto?.estoque ?? (b.temEstoque ? (b.estoque.get(codigo) ?? 0) : null);
  const wms = b.wms.filter((w) => w.codigo === codigo).sort((x, y) => x.galpao - y.galpao || x.nivel - y.nivel || fmtEnd(x).localeCompare(fmtEnd(y)));
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    codigo,
    sig:
      vivo.produto || prod.data
        ? {
            fonte: vivo.fonte,
            aviso: vivo.aviso,
            descricao: vivo.produto?.descricao || b.produtos.get(codigo)?.descricao || codigo,
            unidade: vivo.produto?.unidade ?? b.produtos.get(codigo)?.unidade ?? null,
            estoque,
            grupo: num(prod.data?.grupo),
            subgrupo: num(prod.data?.subgrupo),
            status: prod.data?.status ?? null,
            tipo: prod.data?.tipo ?? null,
            custoAquisicao: num(prod.data?.custo_aquisicao),
            precoUnitario: num(prod.data?.preco_unitario),
            cadastradoEm: prod.data?.cadastrado_em ?? null,
            ultimaEntrada: vivo.produto?.ultimaEntrada ?? null,
            ultimaEntradaQtd: vivo.produto?.ultimaEntradaQtd ?? null,
            ultimaVenda: prod.data?.ultima_venda ?? null,
          }
        : null,
    cadastro: cad.data
      ? {
          comprador: cad.data.comprador ?? null,
          familia: cad.data.familia ?? null,
          fornecedor: cad.data.fornecedor ?? null,
          observacao: cad.data.observacao ?? null,
          grupoCompras: num(cad.data.codigo_compras),
        }
      : null,
    giro: {
      media: g.media,
      curva: g.curva,
      dias: g.media > 0 && estoque !== null ? estoque / g.media : null,
      categoria: categoriaPorDias(estoque ?? 0, g.media),
      vendas: b.meses.map((mes, i) => ({ mes, quantidade: g.vendas[i] })),
    },
    capacidade: {
      definida: caps.get(codigo)?.capacidade ?? null,
      definidaPor: caps.get(codigo)?.usuarioNome ?? '',
      definidaEm: caps.get(codigo)?.atualizadoEm ?? null,
      porCurva: Math.ceil(g.media * par.dias[g.curva]),
      diasCurva: par.dias[g.curva],
    },
    pendentes: (pend.data ?? []).map((x) => ({ pedido: Number(x.pedido), previsao: x.previsao ?? null, saldo: Number(x.saldo) })),
    picking: b.picking
      .filter((p) => p.codigo === codigo)
      .map((p) => ({
        galpao: p.galpao,
        endereco: fmtEnd(p),
        saldoWms: wms.filter((w) => w.galpao === p.galpao && fmtEnd(w) === fmtEnd(p)).reduce((t, w) => t + w.saldo, 0),
      })),
    wms,
    lidoEm: b.lidoEm,
  };
}

/** Endereços do aéreo de um galpão (WMS, nível 1 para cima), com os vazios da última leitura do mapa. */
export async function listarAereo(sb: SupabaseClient, galpao: Galpao): Promise<{ lidoEm: string | null; posicoes: PosicaoAereo[] }> {
  const [{ data: mapa, error: e1 }, linhas] = await Promise.all([
    sb.from('est_wms_mapas').select('lido_em,resumo').eq('galpao', galpao).maybeSingle(),
    todas<{ rua: number; predio: number; nivel: number; apto: number; codigo: string; descricao: string | null; um: string | null; saldo: number; empenho: number }>(
      sb,
      'est_wms_posicoes',
      'rua,predio,nivel,apto,codigo,descricao,um,saldo,empenho',
      (q) => q.eq('galpao', galpao).gt('nivel', 0),
    ),
  ]);
  if (e1) throw new Error(e1.message);
  const b = await carregarBase(sb);
  const ocupados = new Set(linhas.map((l) => fmtEnd(l)));
  const vazios = ((mapa?.resumo as { mapa?: [number, number, number, number, number, number][] } | null)?.mapa ?? [])
    .filter(([, , n]) => n > 0)
    .map(([rua, predio, nivel, apto]) => ({ rua, predio, nivel, apto }))
    .filter((x) => !ocupados.has(fmtEnd(x)));
  const posicoes: PosicaoAereo[] = [
    ...linhas.map((l) => {
      const g = giroDe(b, l.codigo);
      const saldo = Number(l.saldo) || 0;
      return {
        rua: l.rua,
        predio: l.predio,
        nivel: l.nivel,
        apto: l.apto,
        codigo: l.codigo as string | null,
        descricao: b.produtos.get(l.codigo)?.descricao || l.descricao || l.codigo,
        um: l.um || b.produtos.get(l.codigo)?.unidade || '',
        saldo,
        empenho: Number(l.empenho) || 0,
        estoqueSig: b.temEstoque ? (b.estoque.get(l.codigo) ?? 0) : null,
        dias: g.media > 0 ? saldo / g.media : null,
      };
    }),
    ...vazios.map((x) => ({ ...x, codigo: null, descricao: '', um: '', saldo: 0, empenho: 0, estoqueSig: null, dias: null })),
  ].sort((x, y) => x.rua - y.rua || x.predio - y.predio || x.nivel - y.nivel || x.apto - y.apto);
  return { lidoEm: (mapa?.lido_em as string | undefined) ?? null, posicoes };
}

