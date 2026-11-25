/**
 * Importação dos romaneios do Fusion DMS (docs/monitoramento/RELATORIOS_PDF.md, Parte B).
 * Mesma filosofia da porta única: compara com o banco, grava SÓ o que mudou (antes/depois),
 * registra em `importacoes` (origem fusion_dms) e gera avisos de conferência.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Aviso } from '@/lib/monitoramento/dados/tipos';

/** Um romaneio lido pelo robô (só as colunas guardadas). */
export interface RomaneioLido {
  id: string; // ID de carga = romaneio
  data: string; // data da operação
  pedidosCabecalho: number | null; // "N Pedidos" do cabeçalho do relatório
  /** "CUSTO / FRETE" do relatório; null = não lido (não mexe no que está no banco). */
  custo?: number | null;
  pedidos: { ordem: number | null; pedido: string; nf: string; valor: number | null; cliente?: string | null; pagamento?: string | null }[];
}

/** cliente_codigo = "Código ERP" do cliente no Fusion (só o código; decisão de 23/11/2026). */
type Linha = { data: string; id_carga: string; ordem: number | null; pedido: string; nf: string; valor: number | null; cliente_codigo: string | null; tipo_pagamento: string | null };
const CAMPOS = ['ordem', 'nf', 'valor', 'cliente_codigo', 'tipo_pagamento'] as const;
const chave = (l: Pick<Linha, 'data' | 'id_carga' | 'pedido'>) => `${l.data}|${l.id_carga}|${l.pedido}`;

export interface ResultadoFusion {
  lidas: number;
  novas: number;
  alteradas: number;
  /** Pedidos que saíram do romaneio desde a última leitura (removidos da tabela). */
  removidas: number;
  iguais: number;
  /** Custo de cada romaneio (tabela custos_romaneio). */
  custos: { novos: number; alterados: number };
  /** Pedidos que ganharam o código do cliente pela 1ª vez (passada de complemento). */
  clientesPreenchidos: number;
  avisos: Aviso[];
  importacaoId: number | null;
}

async function emLotes<T>(itens: T[], tamanho: number, fn: (lote: T[]) => Promise<void>) {
  for (let i = 0; i < itens.length; i += tamanho) await fn(itens.slice(i, i + tamanho));
}

export async function importarRomaneios(
  sb: SupabaseClient,
  romaneios: RomaneioLido[],
  args: { usuarioId: string; arquivoNome: string; previa?: boolean },
): Promise<ResultadoFusion> {
  const avisos: Aviso[] = [];
  const linhas: Linha[] = [];
  for (const r of romaneios) {
    const vistos = new Set<string>();
    for (const p of r.pedidos) {
      if (!p.pedido || !p.nf) {
        avisos.push({ aba: `romaneio ${r.id}`, linha: p.ordem ?? 0, tipo: 'rejeitada', mensagem: `Pedido sem código ou sem NF no romaneio ${r.id} (${r.data}).` });
        continue;
      }
      if (vistos.has(p.pedido)) continue;
      vistos.add(p.pedido);
      linhas.push({ data: r.data, id_carga: r.id, ordem: p.ordem, pedido: p.pedido, nf: p.nf, valor: p.valor, cliente_codigo: p.cliente || null, tipo_pagamento: p.pagamento || null });
    }
    // O cabeçalho do relatório do Fusion não atualiza (19/11/2026): vale só a contagem das linhas de pedido.
  }

  // Comparação com a planilha diária, só para registro. Os NÚMEROS vêm sempre da planilha (ela reflete
  // os canhotos que voltaram da entrega); o Fusion serve para rastrear quais NFs estavam em cada rota.
  // Por isso a diferença é "informativo" (fica na importação, não vai para o sino de notificações).
  const datas = [...new Set(romaneios.map((r) => r.data))];
  const ops = new Map<string, number>();
  // Lotes pequenos: o Supabase devolve no máximo 1.000 linhas por consulta (~35 operações por dia).
  await emLotes(datas, 20, async (lote) => {
    const { data, error } = await sb.from('entregas').select('data,id_carga,pedidos').in('data', lote);
    if (error) throw new Error(error.message);
    for (const o of data ?? []) ops.set(`${o.data}|${o.id_carga}`, o.pedidos);
  });
  for (const r of romaneios) {
    const pedPlanilha = ops.get(`${r.data}|${r.id}`);
    if (pedPlanilha === undefined) {
      avisos.push({ aba: `romaneio ${r.id}`, linha: 0, tipo: 'informativo', mensagem: `Romaneio ${r.id} (${r.data}) ainda sem operação no banco (dia antes do corte das 22h?).` });
    } else if (pedPlanilha !== r.pedidos.length) {
      avisos.push({ aba: `romaneio ${r.id}`, linha: 0, tipo: 'informativo', mensagem: `Romaneio ${r.id} (${r.data}): ${r.pedidos.length} linha(s) de pedido no Fusion, ${pedPlanilha} pedido(s) na planilha diária (vale a planilha).` });
    }
  }

  // Diferença com o banco.
  const existentes = new Map<string, Linha>();
  const ids = [...new Set(romaneios.map((r) => r.id))];
  // Até ~35 pedidos por romaneio: 20 romaneios por consulta ficam abaixo do limite de 1.000 linhas.
  await emLotes(ids, 20, async (lote) => {
    const { data, error } = await sb.from('pedidos').select('data,id_carga,ordem,pedido,nf,valor,cliente_codigo,tipo_pagamento').in('id_carga', lote);
    if (error) throw new Error(error.message);
    for (const l of (data ?? []) as Linha[]) existentes.set(chave(l), { ...l, valor: l.valor === null ? null : Number(l.valor) });
  });
  const gravar: Linha[] = [];
  const alteracoes: { tabela: string; chave: string; campos: { campo: string; antes: unknown; depois: unknown }[] }[] = [];
  let novas = 0;
  let iguais = 0;
  let preenchidos = 0;
  for (const l of linhas) {
    const atual = existentes.get(chave(l));
    if (!atual) {
      novas++;
      gravar.push(l);
      continue;
    }
    const campos = CAMPOS.filter((c) => l[c] !== null && l[c] !== atual[c]).map((c) => ({ campo: c, antes: atual[c], depois: l[c] }));
    if (!campos.length) {
      iguais++;
      continue;
    }
    // Código do cliente preenchido pela 1ª vez (passada de complemento): grava, mas não entra no antes/depois
    // (seriam ~20 mil "alterações" sem informação). Mudança de um código JÁ gravado continua registrada.
    const registrar = campos.filter((c) => !((c.campo === 'cliente_codigo' || c.campo === 'tipo_pagamento') && c.antes === null));
    if (registrar.length) alteracoes.push({ tabela: 'pedidos', chave: `${l.data} | ${l.id_carga} | pedido ${l.pedido}`, campos: registrar });
    else preenchidos++;
    gravar.push({ ...atual, ...Object.fromEntries(campos.map((c) => [c.campo, c.depois])) } as Linha);
  }
  // Pedidos que SAÍRAM do romaneio desde a última leitura (decisão de 19/11/2026: no Fusion, a NF que
  // volta para reentrega sai do romaneio original e só aparece onde foi entregue). Ficar com eles daria a
  // NF como entregue no dia errado. Proteção: romaneio lido sem nenhum pedido não remove nada.
  const lidosPorRomaneio = new Map<string, Set<string>>();
  for (const l of linhas) {
    const k = `${l.data}|${l.id_carga}`;
    lidosPorRomaneio.set(k, (lidosPorRomaneio.get(k) ?? new Set()).add(l.pedido));
  }
  const remover = [...existentes.values()].filter((x) => {
    const lidos = lidosPorRomaneio.get(`${x.data}|${x.id_carga}`);
    return lidos && lidos.size > 0 && !lidos.has(x.pedido);
  });
  for (const x of remover) {
    alteracoes.push({ tabela: 'pedidos', chave: `${x.data} | ${x.id_carga} | pedido ${x.pedido}`, campos: [{ campo: 'removido', antes: `NF ${x.nf}`, depois: 'saiu do romaneio' }] });
  }
  // Custo de cada romaneio ("CUSTO / FRETE"): também só o que mudou, com antes/depois.
  const custosBanco = new Map<string, number>();
  await emLotes(ids, 100, async (lote) => {
    const { data, error } = await sb.from('custos_romaneio').select('data,id_carga,custo').in('id_carga', lote);
    if (error) throw new Error(error.message);
    for (const c of data ?? []) custosBanco.set(`${c.data}|${c.id_carga}`, Number(c.custo));
  });
  const custosGravar: { data: string; id_carga: string; custo: number }[] = [];
  let custosNovos = 0;
  for (const r of romaneios) {
    if (r.custo === null || r.custo === undefined) continue;
    const k = `${r.data}|${r.id}`;
    const atual = custosBanco.get(k);
    if (atual === r.custo) continue;
    if (atual === undefined) custosNovos++;
    else alteracoes.push({ tabela: 'custos_romaneio', chave: `${r.data} | ${r.id}`, campos: [{ campo: 'custo', antes: atual, depois: r.custo }] });
    custosGravar.push({ data: r.data, id_carga: r.id, custo: r.custo });
  }
  const custos = { novos: custosNovos, alterados: custosGravar.length - custosNovos };

  const resultado = {
    lidas: linhas.length,
    novas,
    alteradas: alteracoes.filter((a) => a.tabela === 'pedidos').length - remover.length,
    removidas: remover.length,
    iguais,
    custos,
    clientesPreenchidos: preenchidos,
    avisos,
    importacaoId: null as number | null,
  };
  if (args.previa || (!gravar.length && !remover.length && !custosGravar.length)) return resultado;

  const { data: imp, error: errImp } = await sb
    .from('importacoes')
    .insert({
      origem: 'fusion_dms',
      arquivo_nome: args.arquivoNome,
      usuario_id: args.usuarioId,
      linhas_lidas: linhas.length,
      linhas_novas: novas + custosNovos,
      linhas_atualizadas: alteracoes.length,
      linhas_rejeitadas: avisos.filter((a) => a.tipo === 'rejeitada').length,
      avisos,
      alteracoes,
    })
    .select('id')
    .single();
  if (errImp || !imp) throw new Error(`Erro ao registrar a importação: ${errImp?.message}`);
  const agora = new Date().toISOString();
  await emLotes(gravar, 500, async (lote) => {
    const { error } = await sb
      .from('pedidos')
      .upsert(lote.map((l) => ({ ...l, importacao_id: imp.id, atualizado_em: agora })), { onConflict: 'data,id_carga,pedido' });
    if (error) throw new Error(`Erro ao gravar pedidos: ${error.message}`);
  });
  await emLotes(custosGravar, 500, async (lote) => {
    const { error } = await sb
      .from('custos_romaneio')
      .upsert(lote.map((c) => ({ ...c, importacao_id: imp.id, atualizado_em: agora })), { onConflict: 'data,id_carga' });
    if (error) throw new Error(`Erro ao gravar custos: ${error.message}`);
  });
  // Antes de remover, guarda a linha (código do cliente e valor da NF que saiu; regras 53 e 56).
  if (remover.length) {
    const { error } = await sb.from('pedidos_removidos').insert(
      remover.map((x) => ({ data: x.data, id_carga: x.id_carga, ordem: x.ordem, pedido: x.pedido, nf: x.nf, valor: x.valor, cliente_codigo: x.cliente_codigo, tipo_pagamento: x.tipo_pagamento, importacao_id: imp.id })),
    );
    if (error) throw new Error(`Erro ao guardar pedido que saiu do romaneio: ${error.message}`);
  }
  for (const x of remover) {
    const { error } = await sb.from('pedidos').delete().eq('data', x.data).eq('id_carga', x.id_carga).eq('pedido', x.pedido);
    if (error) throw new Error(`Erro ao remover pedido que saiu do romaneio: ${error.message}`);
  }
  return { ...resultado, importacaoId: imp.id };
}
