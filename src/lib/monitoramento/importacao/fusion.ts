/**
 * Importação dos romaneios do Fusion DMS (docs/monitoramento/RELATORIOS_PDF.md, Parte B).
 * Mesma filosofia da porta única: compara com o banco, grava SÓ o que mudou (antes/depois),
 * registra em `importacoes` (origem fusion_dms) e gera avisos de conferência.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Aviso } from '@/lib/monitoramento/dados/tipos';
import { APELIDOS, lerDataHora, lerKm, lerNumeroBR, lerRomaneio, transportadorasConhecidas, type CabecalhoRomaneio } from '@/lib/monitoramento/regras/transportadora';

/** Um romaneio lido pelo robô (só as colunas guardadas). */
export interface RomaneioLido {
  id: string; // ID de carga = romaneio
  data: string; // data da operação
  pedidosCabecalho: number | null; // "N Pedidos" do cabeçalho do relatório
  /** "CUSTO / FRETE" do relatório; null = não lido (não mexe no que está no banco). */
  custo?: number | null;
  /** Quando a página foi lida (ISO). Define a ordem das leituras do custo. */
  lidoEm?: string;
  /** Cabeçalho (veículo e equipe); ausente = lido antes de 10/12/2026 (não mexe no banco). */
  cabecalho?: CabecalhoRomaneio;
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
  /** Custo de cada romaneio (custos_romaneio): novos = congelados agora; alterados = o Fusion mostra
   *  valor diferente do congelado (vai só para o histórico; o congelado não muda). */
  custos: { novos: number; alterados: number };
  /** Cabeçalhos (veículo, transportadora, equipe) novos ou alterados em romaneios_fusion. */
  cabecalhos: number;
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
  // Custo de cada romaneio ("CUSTO / FRETE"), decisão de 10/12/2026: o PRIMEIRO valor lido fica congelado
  // em custos_romaneio.custo. Quando o romaneio é fechado, à noite, o Fusion soma sozinho o valor de um
  // ajudante (140/160/170) e o valor fica errado: leitura diferente vai só para custo_ultimo e o histórico.
  type CustoBanco = { custo: number; custo_ultimo: number | null; ultimo_lido_em: string | null };
  const custosBanco = new Map<string, CustoBanco>();
  await emLotes(ids, 100, async (lote) => {
    const { data, error } = await sb.from('custos_romaneio').select('data,id_carga,custo,custo_ultimo,ultimo_lido_em').in('id_carga', lote);
    if (error) throw new Error(error.message);
    for (const c of data ?? [])
      custosBanco.set(`${c.data}|${c.id_carga}`, { custo: Number(c.custo), custo_ultimo: c.custo_ultimo === null ? null : Number(c.custo_ultimo), ultimo_lido_em: c.ultimo_lido_em });
  });
  const agoraIso = new Date().toISOString();
  const custosNovos: { data: string; id_carga: string; custo: number; lido_em: string; custo_ultimo: number; ultimo_lido_em: string }[] = [];
  const custosUltimo: { data: string; id_carga: string; custo_ultimo: number; ultimo_lido_em: string }[] = [];
  const leituras: { data: string; id_carga: string; custo: number; lido_em: string }[] = [];
  let custosAlterados = 0;
  for (const r of romaneios) {
    if (r.custo === null || r.custo === undefined) continue;
    const k = `${r.data}|${r.id}`;
    const lidoEm = r.lidoEm ?? agoraIso;
    const atual = custosBanco.get(k);
    if (!atual) {
      custosNovos.push({ data: r.data, id_carga: r.id, custo: r.custo, lido_em: lidoEm, custo_ultimo: r.custo, ultimo_lido_em: lidoEm });
      leituras.push({ data: r.data, id_carga: r.id, custo: r.custo, lido_em: lidoEm });
      continue;
    }
    // Leitura antiga (arquivo local regravado com --so-gravar) não passa na frente de uma mais nova.
    if (atual.ultimo_lido_em && Date.parse(lidoEm) <= Date.parse(atual.ultimo_lido_em)) continue;
    const ultimo = atual.custo_ultimo ?? atual.custo;
    if (ultimo === r.custo) continue;
    alteracoes.push({ tabela: 'custos_romaneio', chave: `${r.data} | ${r.id}`, campos: [{ campo: 'custo_ultimo', antes: ultimo, depois: r.custo }] });
    custosUltimo.push({ data: r.data, id_carga: r.id, custo_ultimo: r.custo, ultimo_lido_em: lidoEm });
    leituras.push({ data: r.data, id_carga: r.id, custo: r.custo, lido_em: lidoEm });
    if (r.custo !== atual.custo) {
      custosAlterados++;
      avisos.push({ aba: `romaneio ${r.id}`, linha: 0, tipo: 'informativo', mensagem: `Romaneio ${r.id} (${r.data}): o Fusion agora mostra R$ ${r.custo.toFixed(2)} (primeira leitura: R$ ${atual.custo.toFixed(2)}). O relatório de transportadoras calcula o valor pela tabela.` });
    }
  }
  const custos = { novos: custosNovos.length, alterados: custosAlterados };

  // Cabeçalho do romaneio: veículo, transportadora e equipe (só o que mudou, com antes/depois).
  const comCabecalho = romaneios.filter((r) => r.cabecalho);
  const cabecalhosGravar: Record<string, unknown>[] = [];
  if (comCabecalho.length) {
    // Base para reconhecer "PEY1F60 GALDENCIO" (sem colchete): as da tabela de valores (migração 0053) e as que
    // aparecem entre colchetes nesta leitura. Não lê o histórico inteiro a cada captura (consumo de dados).
    const conhecidas = transportadorasConhecidas(comCabecalho.map((r) => r.cabecalho!.veiculoDescricao));
    for (const a of Object.keys(APELIDOS)) conhecidas.add(a);
    const tabelaTr = await sb.from('transportadoras').select('nome');
    for (const t of tabelaTr.data ?? []) conhecidas.add(t.nome as string);
    // Colunas da migração 0055 (Carga ERP, peso, valor da carga, entregas): só grava se já existirem.
    const com0055 = !(await sb.from('romaneios_fusion').select('carga_erp').limit(1)).error;
    const ordenado = (o: Record<string, string> | null) => JSON.stringify(Object.entries(o ?? {}).sort());
    type Detalhe = { cargaErp: string | null; peso: number | null; valorCarga: number | null; entregas: number | null };
    const compilados = new Set<string>();
    const cabBanco = new Map<string, { veiculo: string | null; tipo: string | null; campos: Record<string, string> | null; transportadora: string | null; km: number | null; destino: string | null; inicio: string | null; termino: string | null } & Detalhe>();
    await emLotes([...new Set(comCabecalho.map((r) => r.id))], 100, async (lote) => {
      const { data, error } = await sb
        .from('romaneios_fusion')
        .select(`data,id_carga,veiculo_descricao,tipo_veiculo,campos_equipe,transportadora,km,destino,data_inicio,data_termino${com0055 ? ',carga_erp,peso,valor_carga,qtd_entregas,compilado_em' : ''}`)
        .in('id_carga', lote);
      if (error) throw new Error(error.message);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const c of (data ?? []) as any[]) {
        // Romaneio já compilado (mais antigo que parametros_frete.dias_detalhe): não volta a guardar o bruto.
        if (c.compilado_em) {
          compilados.add(`${c.data}|${c.id_carga}`);
          continue;
        }
        cabBanco.set(`${c.data}|${c.id_carga}`, {
          veiculo: c.veiculo_descricao,
          tipo: c.tipo_veiculo,
          campos: c.campos_equipe,
          transportadora: c.transportadora,
          km: c.km == null ? null : Number(c.km),
          destino: c.destino,
          inicio: c.data_inicio ? new Date(c.data_inicio).toISOString() : null,
          termino: c.data_termino ? new Date(c.data_termino).toISOString() : null,
          cargaErp: c.carga_erp ?? null,
          peso: c.peso == null ? null : Number(c.peso),
          valorCarga: c.valor_carga == null ? null : Number(c.valor_carga),
          entregas: c.qtd_entregas ?? null,
        });
      }
    });
    for (const r of comCabecalho) {
      if (compilados.has(`${r.data}|${r.id}`)) continue;
      const cab = r.cabecalho!;
      const t = lerRomaneio(cab, conhecidas);
      const antes = cabBanco.get(`${r.data}|${r.id}`);
      // Leitura antiga (sem km/destino) não apaga o que já está no banco.
      const km = cab.destino === undefined ? (antes?.km ?? null) : lerKm(cab.kmTexto);
      const destino = cab.destino === undefined ? (antes?.destino ?? null) : (cab.destino ?? null);
      const inicio = cab.inicioTexto === undefined ? (antes?.inicio ?? null) : lerDataHora(cab.inicioTexto);
      const termino = cab.terminoTexto === undefined ? (antes?.termino ?? null) : lerDataHora(cab.terminoTexto);
      // Leitura de antes da migração 0055 (sem Carga ERP) não apaga o que já está no banco.
      const novo = cab.cargaErp !== undefined;
      const det: Detalhe = {
        cargaErp: novo ? (cab.cargaErp ?? null) : (antes?.cargaErp ?? null),
        peso: novo ? lerNumeroBR(cab.pesoTexto) : (antes?.peso ?? null),
        valorCarga: novo ? lerNumeroBR(cab.valorCargaTexto) : (antes?.valorCarga ?? null),
        entregas: novo ? lerNumeroBR(cab.entregasTexto) : (antes?.entregas ?? null),
      };
      if (
        antes &&
        antes.veiculo === cab.veiculoDescricao &&
        antes.tipo === t.tipoVeiculo &&
        antes.transportadora === t.transportadora &&
        ordenado(antes.campos) === ordenado(cab.campos) &&
        antes.km === km &&
        antes.destino === destino &&
        antes.inicio === inicio &&
        antes.termino === termino &&
        (!com0055 || (antes.cargaErp === det.cargaErp && antes.peso === det.peso && antes.valorCarga === det.valorCarga && antes.entregas === det.entregas))
      )
        continue;
      if (antes)
        alteracoes.push({
          tabela: 'romaneios_fusion',
          chave: `${r.data} | ${r.id}`,
          campos: [{ campo: 'cabecalho', antes: { veiculo: antes.veiculo, transportadora: antes.transportadora, equipe: antes.campos, km: antes.km, destino: antes.destino }, depois: { veiculo: cab.veiculoDescricao, transportadora: t.transportadora, equipe: cab.campos, km, destino } }],
        });
      if (t.transportadoraSemColchete)
        avisos.push({ aba: `romaneio ${r.id}`, linha: 0, tipo: 'informativo', mensagem: `Romaneio ${r.id} (${r.data}): transportadora ${t.transportadora} reconhecida sem colchete em "${cab.veiculoDescricao}".` });
      cabecalhosGravar.push({
        data: r.data,
        id_carga: r.id,
        veiculo_descricao: cab.veiculoDescricao,
        placa: t.placa,
        tipo_veiculo: t.tipoVeiculo,
        transportadora: t.transportadora,
        transportadora_sem_colchete: t.transportadoraSemColchete,
        campos_equipe: cab.campos,
        equipe: t.equipe.map((p) => ({ campo: p.campo, nome: p.nome, prefixo: p.prefixo, funcao: p.funcao, transportadora: p.transportadora, da_transportadora: p.daTransportadora })),
        ajudantes: t.ajudantes,
        ajudantes_da_transportadora: t.ajudantesDaTransportadora,
        km,
        destino,
        data_inicio: inicio,
        data_termino: termino,
        ...(com0055 ? { carga_erp: det.cargaErp, peso: det.peso, valor_carga: det.valorCarga, qtd_entregas: det.entregas } : {}),
      });
    }
  }

  const resultado = {
    lidas: linhas.length,
    novas,
    alteradas: alteracoes.filter((a) => a.tabela === 'pedidos').length - remover.length,
    removidas: remover.length,
    iguais,
    custos,
    cabecalhos: cabecalhosGravar.length,
    clientesPreenchidos: preenchidos,
    avisos,
    importacaoId: null as number | null,
  };
  if (args.previa || (!gravar.length && !remover.length && !custosNovos.length && !custosUltimo.length && !cabecalhosGravar.length)) return resultado;

  const { data: imp, error: errImp } = await sb
    .from('importacoes')
    .insert({
      origem: 'fusion_dms',
      arquivo_nome: args.arquivoNome,
      usuario_id: args.usuarioId,
      linhas_lidas: linhas.length,
      linhas_novas: novas + custosNovos.length,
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
  await emLotes(custosNovos, 500, async (lote) => {
    // ignoreDuplicates: se outra execução congelou o valor antes, o primeiro continua valendo.
    const { error } = await sb
      .from('custos_romaneio')
      .upsert(lote.map((c) => ({ ...c, importacao_id: imp.id, atualizado_em: agora })), { onConflict: 'data,id_carga', ignoreDuplicates: true });
    if (error) throw new Error(`Erro ao gravar custos: ${error.message}`);
  });
  for (const c of custosUltimo) {
    const { error } = await sb
      .from('custos_romaneio')
      .update({ custo_ultimo: c.custo_ultimo, ultimo_lido_em: c.ultimo_lido_em, atualizado_em: agora })
      .eq('data', c.data)
      .eq('id_carga', c.id_carga);
    if (error) throw new Error(`Erro ao gravar a última leitura do custo: ${error.message}`);
  }
  await emLotes(leituras, 500, async (lote) => {
    const { error } = await sb.from('custos_romaneio_leituras').insert(lote.map((l) => ({ ...l, importacao_id: imp.id })));
    if (error) throw new Error(`Erro ao gravar o histórico do custo: ${error.message}`);
  });
  await emLotes(cabecalhosGravar, 500, async (lote) => {
    const { error } = await sb
      .from('romaneios_fusion')
      .upsert(lote.map((c) => ({ ...c, importacao_id: imp.id, atualizado_em: agora })), { onConflict: 'data,id_carga' });
    if (error) throw new Error(`Erro ao gravar veículo e equipe do romaneio: ${error.message}`);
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
