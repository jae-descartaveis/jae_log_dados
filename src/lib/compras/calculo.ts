import type { SupabaseClient } from '@supabase/supabase-js';
import { DIAS_DETALHADOS, FORA_DO_TODOS, ORDEM_COMPRADORES, SEM_COMPRADOR, type Curva, type DadosCompras, type ItemCompras, type OpcoesReferencia, type Posicao, type Referencia, type Chegada } from './tipos';

/**
 * Cálculo do Compras (07/12/2026), feito ao abrir a tela (cerca de 1.700 grupos: rápido). Lê as tabelas cp_
 * (coleta do SIG2000 + cadastro da planilha) e aplica as regras de docs/compras/REGRAS.md, por grupo IQS
 * (Código Compras da planilha). Só entram os itens que estão no cadastro da planilha.
 */

const LEAD_TIME = 40 + 5;
const MESES_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
/** Feriados do Rio que o SIG não traz (a regra desconta feriados nacionais e do RJ): São Sebastião e São Jorge. */
const FERIADOS_RJ = ['01-20', '04-23'];

const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** Primeiro dia do mês, `n` meses depois (n negativo = antes). */
const mesDe = (iso: string, n: number) => {
  const d = new Date(`${iso.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};

/** Chave de cada tabela: ordena as páginas (sem ordem fixa o banco pode repetir ou pular linhas entre elas). */
const CHAVE: Record<string, string[]> = {
  cp_cadastro: ['codigo'],
  cp_produtos: ['codigo'],
  cp_estoque: ['data', 'codigo'],
  cp_pendentes: ['pedido', 'grupo', 'subgrupo', 'produto'],
  cp_vendas_mes: ['mes', 'codigo'],
  cp_vendas_dia: ['data', 'codigo'],
  cp_feriados: ['data'],
  cp_fornecedores: ['codigo'],
  // Estoque (09/12/2026, lib/estoque/consolidadoBanco.ts) usa o mesmo leitor.
  est_picking: ['id'],
  est_wms_posicoes: ['id'],
};

/** Todas as linhas de uma consulta, em páginas de 1.000 (limite do banco), lidas em paralelo e em ordem fixa. */
export async function todas<T>(sb: SupabaseClient, tabela: string, colunas: string, filtro: (q: any) => any = (q) => q): Promise<T[]> {
  const chave = CHAVE[tabela];
  if (!chave) throw new Error(`${tabela}: falta a chave de ordenação em calculo.ts`);
  const ordenar = (q: any) => chave.reduce((x, c) => x.order(c, { ascending: true }), q);
  const { count, error } = await filtro(sb.from(tabela).select(colunas, { count: 'exact', head: true }));
  if (error) throw new Error(`${tabela}: ${error.message}`);
  const paginas = Math.ceil((count ?? 0) / 1000);
  const partes = await Promise.all(
    Array.from({ length: paginas }, async (_, p) => {
      const { data, error: e } = await ordenar(filtro(sb.from(tabela).select(colunas))).range(p * 1000, p * 1000 + 999);
      if (e) throw new Error(`${tabela}: ${e.message}`);
      return (data ?? []) as T[];
    }),
  );
  return partes.flat();
}

/**
 * Dias e meses que podem ser vistos no painel (07/12/2026), dentro do que a coleta já guarda: os dias com retrato de
 * estoque dos últimos 60 dias (antes disso a compactação apaga o detalhe) e os meses com estoque guardado (o último
 * dia de cada mês fica para sempre). Sai do registro das coletas, que é pequeno.
 */
export async function opcoesReferencia(sb: SupabaseClient, hoje: string): Promise<OpcoesReferencia> {
  const { data, error } = await sb.from('cp_coletas').select('inicio,resumo').eq('ok', true).order('id', { ascending: false }).limit(3000);
  if (error) throw new Error(`cp_coletas: ${error.message}`);
  const diaSP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });
  const datas = new Set<string>();
  for (const c of data ?? []) if ((c.resumo as { estoque?: number } | null)?.estoque) datas.add(diaSP.format(new Date(c.inicio as string)));
  const limite = somarDias(hoje, -DIAS_DETALHADOS);
  const todas = [...datas].filter((d) => d <= hoje).sort().reverse();
  return { dias: todas.filter((d) => d > limite), meses: [...new Set(todas.map((d) => d.slice(0, 7)))] };
}

interface Cad {
  codigo: string;
  codigo_compras: number;
  comprador: string | null;
  prazo_dias: number | null;
  observacao: string | null;
  fornecedor: string | null;
  familia: string | null;
}

/**
 * `ref` escolhe o que ver (07/12/2026). Dia D: estoque do fim do dia D e vendas até a véspera, como se a tela fosse
 * aberta em D. Mês fechado M: estoque do último dia guardado de M e o mês M inteiro como "mês atual" (posição no
 * fechamento do mês). Mês corrente = hoje. Pendentes, custo e última entrada/venda são sempre os da última coleta
 * (a coleta não guarda histórico deles).
 */
export async function calcularCompras(sb: SupabaseClient, hoje: string, ref: Referencia = { tipo: 'dia', valor: hoje }): Promise<DadosCompras> {
  const fechado = ref.tipo === 'mes' && ref.valor < hoje.slice(0, 7);
  const diaRef = ref.tipo === 'dia' ? ref.valor : fechado ? `${ref.valor}-01` : hoje; // um dia do "mês atual" da tela
  const m0 = mesDe(diaRef, 0);
  const fimMes = somarDias(mesDe(diaRef, 1), -1);
  /** Último dia com vendas contadas: a véspera do dia escolhido, ou o fim do mês fechado. */
  const corte = fechado ? fimMes : somarDias(diaRef, -1);
  const mesesIni = Array.from({ length: 7 }, (_, i) => mesDe(diaRef, i - 6)); // 6 fechados + o "atual"
  const [deEst, ateEst] = fechado ? [m0, fimMes] : diaRef === hoje ? ['2000-01-01', hoje] : [diaRef, diaRef];
  const { data: ultimoEstoque, error: erroEst } = await sb.from('cp_estoque').select('data').gte('data', deEst).lte('data', ateEst).order('data', { ascending: false }).limit(1).maybeSingle();
  if (erroEst) throw new Error(`cp_estoque: ${erroEst.message}`);
  const dataEstoque = (ultimoEstoque?.data as string | undefined) ?? null;
  if (!dataEstoque && diaRef !== hoje) throw new Error(`Não há estoque guardado para ${ref.valor.split('-').reverse().join('/')}.`);

  const [cadastro, produtos, estoque, pendentes, vendasMes, vendasHoje, feriados, fornecedores, coleta, importacao] = await Promise.all([
    todas<Cad>(sb, 'cp_cadastro', 'codigo,codigo_compras,comprador,prazo_dias,observacao,fornecedor,familia'),
    todas<{ codigo: string; descricao: string; custo_aquisicao: number | null; ultima_entrada: string | null; ultima_venda: string | null }>(
      sb,
      'cp_produtos',
      'codigo,descricao,custo_aquisicao,ultima_entrada,ultima_venda',
    ),
    dataEstoque ? todas<{ codigo: string; estoque: number }>(sb, 'cp_estoque', 'codigo,estoque', (q) => q.eq('data', dataEstoque)) : Promise.resolve([]),
    todas<{ codigo: string | null; saldo: number; previsao: string | null; fornecedor_cod: number | null }>(sb, 'cp_pendentes', 'codigo,saldo,previsao,fornecedor_cod'),
    todas<{ mes: string; codigo: string; quantidade: number; valor: number }>(sb, 'cp_vendas_mes', 'mes,codigo,quantidade,valor', (q) => q.gte('mes', mesesIni[0])),
    // Dias do "mês atual" depois do corte (o próprio dia escolhido em diante): saem da coluna do mês.
    corte >= fimMes
      ? Promise.resolve([])
      : todas<{ codigo: string; quantidade: number }>(sb, 'cp_vendas_dia', 'codigo,quantidade', (q) => q.gt('data', corte).lte('data', fimMes)),
    todas<{ data: string }>(sb, 'cp_feriados', 'data'),
    todas<{ codigo: number; razao: string; fantasia: string }>(sb, 'cp_fornecedores', 'codigo,razao,fantasia'),
    sb.from('cp_coletas').select('fim').eq('ok', true).order('id', { ascending: false }).limit(1).maybeSingle(),
    sb.from('cp_cadastro_importacoes').select('em,arquivo,itens').order('id', { ascending: false }).limit(1).maybeSingle(),
  ]);

  // Dias úteis: sem sábado, domingo, feriados do SIG e do RJ.
  const fer = new Set(feriados.map((f) => f.data));
  const util = (iso: string) => {
    const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
    return dow !== 0 && dow !== 6 && !fer.has(iso) && !FERIADOS_RJ.includes(iso.slice(5));
  };
  const contar = (de: string, ate: string) => {
    let n = 0;
    for (let d = de; d <= ate; d = somarDias(d, 1)) if (util(d)) n++;
    return n;
  };
  const diasUteis = {
    media: contar(mesDe(diaRef, -3), corte), // 3 meses fechados + mês atual até o corte (véspera)
    mesPassados: contar(m0, corte),
    mes: contar(m0, fimMes),
    porMes: mesesIni.map((m) => contar(m, somarDias(mesDe(m, 1), -1))),
  };

  const prod = new Map(produtos.map((p) => [p.codigo, p]));
  const est = new Map<string, number>();
  for (const e of estoque) est.set(e.codigo, (est.get(e.codigo) ?? 0) + Number(e.estoque));
  const pend = new Map<string, number>();
  const chegada = new Map<string, string>();
  for (const p of pendentes) {
    if (!p.codigo) continue;
    pend.set(p.codigo, (pend.get(p.codigo) ?? 0) + Number(p.saldo));
    if (p.previsao && p.previsao >= hoje && (!chegada.has(p.codigo) || p.previsao < chegada.get(p.codigo)!)) chegada.set(p.codigo, p.previsao);
  }
  // Vendas por item e mês (o mês atual só até o corte: sem o dia escolhido nem os seguintes).
  const iMes = new Map(mesesIni.map((m, i) => [m, i]));
  const vend = new Map<string, number[]>();
  const vendR = new Map<string, number[]>();
  const valor = new Map<string, number>();
  for (const v of vendasMes) {
    const i = iMes.get(v.mes);
    if (i === undefined) continue;
    const l = vend.get(v.codigo) ?? Array(7).fill(0);
    l[i] += Number(v.quantidade);
    vend.set(v.codigo, l);
    const r = vendR.get(v.codigo) ?? Array(7).fill(0);
    r[i] += Number(v.valor);
    vendR.set(v.codigo, r);
    valor.set(v.codigo, (valor.get(v.codigo) ?? 0) + Number(v.valor));
  }
  // Dias depois do corte: saem da quantidade e, proporcionalmente ao preço médio do mês, do valor.
  for (const v of vendasHoje) {
    const l = vend.get(v.codigo);
    if (!l) continue;
    const q = Number(v.quantidade);
    const r = vendR.get(v.codigo)!;
    const preco = l[6] > 0 ? r[6] / l[6] : 0;
    l[6] = Math.max(0, l[6] - q);
    r[6] = Math.max(0, r[6] - q * preco);
  }

  // Grupos IQS (Código Compras).
  const grupos = new Map<number, Cad[]>();
  for (const c of cadastro) grupos.set(c.codigo_compras, [...(grupos.get(c.codigo_compras) ?? []), c]);

  const itens: (ItemCompras & { _valor: number })[] = [];
  for (const [grupo, membros] of grupos) {
    const vendas = Array(7).fill(0) as number[];
    const vendasValor = Array(7).fill(0) as number[];
    let estoqueG = 0;
    let estoqueValor = 0;
    let pendG = 0;
    let valorG = 0;
    let chegadaG: string | null = null;
    let ultimaEntrada: string | null = null;
    let ultimaVenda: string | null = null;
    for (const m of membros) {
      const e = est.get(m.codigo) ?? 0;
      estoqueG += e;
      estoqueValor += e * Number(prod.get(m.codigo)?.custo_aquisicao ?? 0);
      pendG += pend.get(m.codigo) ?? 0;
      valorG += valor.get(m.codigo) ?? 0;
      (vend.get(m.codigo) ?? []).forEach((q, i) => (vendas[i] += q));
      (vendR.get(m.codigo) ?? []).forEach((q, i) => (vendasValor[i] += q));
      const c = chegada.get(m.codigo);
      if (c && (!chegadaG || c < chegadaG)) chegadaG = c;
      const p = prod.get(m.codigo);
      if (p?.ultima_entrada && (!ultimaEntrada || p.ultima_entrada > ultimaEntrada)) ultimaEntrada = p.ultima_entrada;
      if (p?.ultima_venda && (!ultimaVenda || p.ultima_venda > ultimaVenda)) ultimaVenda = p.ultima_venda;
    }
    // Código e nome exibidos: o item com mais pendente; sem pendente, o de maior venda nos 7 meses.
    const total = (c: string) => (vend.get(c) ?? []).reduce((t, q) => t + q, 0);
    const exibido = [...membros].sort((a, b) => (pend.get(b.codigo) ?? 0) - (pend.get(a.codigo) ?? 0) || total(b.codigo) - total(a.codigo))[0];
    const primeiro = <K extends keyof Cad>(k: K) => membros.find((m) => m[k])?.[k] ?? null;
    const observacao = String(primeiro('observacao') ?? '');
    const obs = observacao.toUpperCase();

    const media = diasUteis.media > 0 ? (vendas[3] + vendas[4] + vendas[5] + vendas[6]) / diasUteis.media : 0;
    const diasEstoque = media > 0 ? estoqueG / media : null;
    const diasComPendentes = media > 0 ? (estoqueG + pendG) / media : null;
    const projecao = diasUteis.mesPassados > 0 ? (vendas[6] / diasUteis.mesPassados) * diasUteis.mes : 0;
    const mesesComVenda = vendas.filter((q) => q > 0).length;

    const especial: Posicao | null = obs.includes('VENDA CASADA') ? 'VENDA CASADA' : /\bNOVO\b/.test(obs) ? 'NOVO' : null;

    let encalhe: ItemCompras['encalhe'] = '';
    if (especial !== 'NOVO' && estoqueG > 0) {
      if (pendG <= 0 && vendas[6] === 0 && mesesComVenda < 2) encalhe = 'ENCALHADO';
      else if (mesesComVenda <= 2) encalhe = 'SEM GIRO';
      else if (ultimaEntrada && ultimaEntrada <= somarDias(fechado ? fimMes : diaRef, -180) && mesesComVenda <= 4) encalhe = 'ENTRADA ANTIGA';
    }

    let posicao: Posicao;
    if (especial) posicao = especial;
    else if (estoqueG <= 0) posicao = 'RUPTURA';
    else if (media === 0 || encalhe === 'ENCALHADO') posicao = 'ESTOQUE OK';
    else if (diasEstoque! < 1) posicao = 'RUPTURA';
    else if (diasEstoque! < 10) posicao = 'CRÍTICO';
    else if (diasEstoque! < 40) posicao = 'ATENÇÃO';
    else if (diasEstoque! < 65) posicao = 'ESTOQUE OK';
    else posicao = 'EXCESSO';

    // Venda atípica: até o 5º dia útil, o último mês fechado contra os 5 anteriores; depois, a projeção contra os 6 fechados.
    let atipica: ItemCompras['atipica'] = '';
    const [x, base] = diasUteis.mesPassados <= 5 ? [vendas[5], vendas.slice(0, 5)] : [projecao, vendas.slice(0, 6)];
    const mediaBase = base.reduce((t, q) => t + q, 0) / base.length;
    if (mediaBase >= 10 && mesesComVenda >= 3) {
      const dp = Math.sqrt(base.reduce((t, q) => t + (q - mediaBase) ** 2, 0) / (base.length - 1));
      if (x >= mediaBase + 2 * dp && x >= 1.3 * mediaBase) atipica = 'up';
      else if (x <= mediaBase - 2 * dp && x <= 0.7 * mediaBase) atipica = 'down';
    }

    const comprar = posicao !== 'VENDA CASADA' && media > 0 && diasComPendentes! < LEAD_TIME;
    const diaTela = fechado ? fimMes : diaRef;
    const semVendaDias = ultimaVenda ? Math.max(0, Math.round((Date.parse(diaTela) - Date.parse(ultimaVenda)) / 864e5)) : null;
    itens.push({
      grupo,
      codigo: exibido.codigo,
      descricao: prod.get(exibido.codigo)?.descricao?.trim() || exibido.codigo,
      itens: membros.map((m) => m.codigo),
      comprador: String(primeiro('comprador') ?? SEM_COMPRADOR),
      familia: String(primeiro('familia') ?? ''),
      fornecedor: String(primeiro('fornecedor') ?? ''),
      observacao,
      curva: 'C',
      posicao,
      estoque: estoqueG,
      estoqueValor,
      pendentes: pendG,
      mediaDiaria: media,
      diasEstoque,
      diasComPendentes,
      vendas,
      vendasValor: vendasValor.map((v) => Math.round(v * 100) / 100),
      mesesComVenda,
      mediaBase,
      comparado: x,
      leadTime: membros.find((m) => m.prazo_dias)?.prazo_dias ?? null,
      semVendaDias,
      projecao,
      comprar,
      sugestao: comprar ? Math.max(0, Math.ceil(media * LEAD_TIME - estoqueG - pendG)) : 0,
      atipica,
      encalhe,
      ultimaEntrada,
      ultimaVenda,
      chegada: chegadaG,
      _valor: valorG,
    });
  }

  // Curva ABC pelo valor vendido nos 7 meses (a planilha não traz a curva): A até 80% do total, B até 95%, C o resto.
  const totalValor = itens.reduce((t, i) => t + i._valor, 0);
  let acum = 0;
  for (const i of [...itens].sort((a, b) => b._valor - a._valor)) {
    const curva: Curva = i._valor <= 0 || totalValor <= 0 ? 'C' : acum / totalValor < 0.8 ? 'A' : acum / totalValor < 0.95 ? 'B' : 'C';
    acum += i._valor;
    i.curva = curva;
  }

  // Previsão de chegada: linhas de pedido em aberto de itens do cadastro, de hoje em diante (pendentes são os de agora).
  const grupoDe = new Map(cadastro.map((c) => [c.codigo, c.codigo_compras]));
  const itemDo = new Map(itens.map((i) => [i.grupo, i]));
  // Nome fantasia, ou a razão social quando o fantasia vem vazio ou mascarado ("********") do SIG.
  const valido = (t: string | null) => (t && !/^[*\s]*$/.test(t) ? t.trim() : '');
  const nomeForn = new Map(fornecedores.map((f) => [f.codigo, valido(f.fantasia) || valido(f.razao)]));
  const chegadas: Chegada[] = [];
  for (const p of pendentes) {
    if (!p.codigo || !p.previsao || p.previsao < hoje || Number(p.saldo) <= 0) continue;
    const g = grupoDe.get(p.codigo);
    const it = g === undefined ? undefined : itemDo.get(g);
    if (!it) continue;
    chegadas.push({
      data: p.previsao,
      codigo: p.codigo,
      grupo: it.grupo,
      descricao: prod.get(p.codigo)?.descricao?.trim() || p.codigo,
      comprador: it.comprador,
      familia: it.familia,
      fornecedor: (p.fornecedor_cod ? nomeForn.get(p.fornecedor_cod) : '') || it.fornecedor,
      quantidade: Number(p.saldo),
    });
  }
  chegadas.sort((a, b) => a.data.localeCompare(b.data) || a.descricao.localeCompare(b.descricao, 'pt-BR'));

  const nomes = [...new Set(itens.map((i) => i.comprador))];
  const compradores = [
    // Ordem do artefato original (Ana, Queiroz, Ricardo, Dayana, Zé); nomes novos depois, em ordem alfabética.
    ...ORDEM_COMPRADORES.filter((c) => nomes.includes(c) && !FORA_DO_TODOS.includes(c)),
    ...nomes.filter((c) => c !== SEM_COMPRADOR && !FORA_DO_TODOS.includes(c) && !ORDEM_COMPRADORES.includes(c)).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    ...FORA_DO_TODOS.filter((c) => nomes.includes(c)),
    ...(nomes.includes(SEM_COMPRADOR) ? [SEM_COMPRADOR] : []),
  ];

  return {
    hoje,
    referencia: ref,
    historico: diaRef !== hoje,
    dataEstoque,
    meses: mesesIni.map((m, i) => MESES_PT[Number(m.slice(5, 7)) - 1] + (i === 6 && !fechado ? '*' : '')),
    compradores,
    itens: itens.map(({ _valor, ...i }) => i).sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR')),
    diasUteis,
    atipicaMesAtual: diasUteis.mesPassados > 5,
    chegadas,
    ultimaColeta: (coleta.data?.fim as string | undefined) ?? null,
    ultimoCadastro: importacao.data ? { em: importacao.data.em as string, arquivo: importacao.data.arquivo as string, itens: Number(importacao.data.itens) } : null,
  };
}
