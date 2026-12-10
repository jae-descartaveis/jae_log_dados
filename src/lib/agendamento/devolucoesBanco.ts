import type { SupabaseClient } from '@supabase/supabase-js';
import { descricaoCurta, fmtQtd, type Devolucao, type ItemDevolucao, type ItemParaDevolver, type MarcaDevolucao, type NotaDevolucao } from './devolucoes';
import { notificarFiscais, notificarOperadores } from './notificacoesBanco';
import { fmtData } from './regras';

/** Leitura e gravação das devoluções de item (04/12/2026), só no servidor. */

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

const COLUNAS_NOTA =
  'chave,numero,serie,emissao,emitente_cnpj,emitente_nome,emitente_fantasia,natureza,valor,valor_produtos,frete,desconto,icms,icms_st,ipi,outras,peso_bruto,peso_liquido,observacoes';

/** NF-e completa (cabeçalho, totais e itens) para o PDF e para montar o pop-up. null se não estiver no banco. */
export async function notaDevolucao(sb: SupabaseClient, chave: string): Promise<NotaDevolucao | null> {
  if (!/^\d{44}$/.test(chave)) return null;
  const [{ data: n, error }, { data: itens, error: e2 }] = await Promise.all([
    sb.from('ag_nfe').select(COLUNAS_NOTA).eq('chave', chave).maybeSingle(),
    sb
      .from('ag_nfe_itens')
      .select('n_item,codigo,ean,ean_trib,descricao,ncm,cfop,unidade,quantidade,valor_unitario,valor,unidade_trib,quantidade_trib,pedido,item_pedido')
      .eq('chave', chave)
      .order('n_item'),
  ]);
  if (error) throw new Error(error.message);
  if (e2) throw new Error(e2.message);
  if (!n) return null;
  return {
    chave: n.chave,
    numero: n.numero,
    serie: n.serie,
    emissao: n.emissao,
    emitenteCnpj: n.emitente_cnpj,
    emitenteNome: n.emitente_nome,
    emitenteFantasia: n.emitente_fantasia,
    natureza: n.natureza,
    valor: num(n.valor),
    valorProdutos: num(n.valor_produtos),
    frete: num(n.frete),
    desconto: num(n.desconto),
    icms: num(n.icms),
    icmsSt: num(n.icms_st),
    ipi: num(n.ipi),
    outras: num(n.outras),
    pesoBruto: num(n.peso_bruto),
    pesoLiquido: num(n.peso_liquido),
    observacoes: n.observacoes,
    itens: (itens ?? []).map((i) => ({
      nItem: i.n_item,
      codigo: i.codigo,
      ean: i.ean,
      eanTrib: i.ean_trib,
      descricao: i.descricao,
      ncm: i.ncm,
      cfop: i.cfop,
      unidade: i.unidade,
      quantidade: num(i.quantidade),
      valorUnitario: num(i.valor_unitario),
      valor: num(i.valor),
      unidadeTrib: i.unidade_trib,
      quantidadeTrib: num(i.quantidade_trib),
      pedido: i.pedido,
      itemPedido: i.item_pedido,
    })),
  };
}

/** Itens escolhidos no Recebimento, para abrir o pop-up já preenchido. Ignora números que não são da nota. */
export function itensParaDevolver(nota: NotaDevolucao, nItens: number[]): ItemParaDevolver[] {
  return nota.itens
    .filter((i) => nItens.includes(i.nItem))
    .map((i) => ({ nItem: i.nItem, codigo: i.codigo, descricao: i.descricao ?? `Item ${i.nItem}`, unidade: i.unidade ?? '', quantidadeNota: i.quantidade }));
}

interface LinhaDevolucao {
  id: number;
  data: string;
  chave: string;
  agendamento_id: number | null;
  criado_em: string;
  usuario_nome: string;
  analisada_em: string | null;
  analisada_por_nome: string | null;
  liberada_em: string | null;
  liberada_por_nome: string | null;
  ag_nfe: { numero: number; emitente_nome: string | null; emitente_fantasia: string | null } | null;
  ag_devolucoes_itens: { n_item: number; codigo: string | null; descricao: string; quantidade: number; unidade: string; motivo: string }[];
}

const SELECT_DEVOLUCAO = 'id,data,chave,agendamento_id,criado_em,usuario_nome,analisada_em,analisada_por_nome,liberada_em,liberada_por_nome,ag_nfe(numero,emitente_nome,emitente_fantasia),ag_devolucoes_itens(n_item,codigo,descricao,quantidade,unidade,motivo)';

function paraDevolucao(l: LinhaDevolucao): Devolucao {
  return {
    id: Number(l.id),
    data: l.data,
    chave: l.chave,
    agendamentoId: l.agendamento_id === null ? null : Number(l.agendamento_id),
    criadoEm: l.criado_em,
    usuarioNome: l.usuario_nome,
    nf: l.ag_nfe?.numero ?? null,
    fornecedor: l.ag_nfe?.emitente_nome ?? l.ag_nfe?.emitente_fantasia ?? '',
    analisadaEm: l.analisada_em,
    analisadaPorNome: l.analisada_por_nome,
    liberadaEm: l.liberada_em,
    liberadaPorNome: l.liberada_por_nome,
    itens: [...(l.ag_devolucoes_itens ?? [])]
      .sort((a, b) => a.n_item - b.n_item)
      .map((i): ItemDevolucao => ({ nItem: i.n_item, codigo: i.codigo, descricao: i.descricao, quantidade: Number(i.quantidade), unidade: i.unidade, motivo: i.motivo })),
  };
}

/**
 * Devoluções com data no período, da mais nova para a mais antiga. Com soLiberadas (10/12/2026), só as já
 * liberadas: a tabela de baixo das telas; as que aguardam liberação ficam em listarAguardando.
 */
export async function listarDevolucoes(sb: SupabaseClient, de: string, ate: string, soLiberadas = false): Promise<Devolucao[]> {
  let q = sb.from('ag_devolucoes').select(SELECT_DEVOLUCAO).gte('data', de).lte('data', ate);
  if (soLiberadas) q = q.not('liberada_em', 'is', null);
  const { data, error } = await q
    .order('data', { ascending: false })
    .order('id', { ascending: false })
    .limit(1000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as LinhaDevolucao[]).map(paraDevolucao);
}

/** Todas as devoluções ainda não liberadas (10/12/2026), sem filtro de data: a tabela de cima, da mais antiga para a mais nova. */
export async function listarAguardando(sb: SupabaseClient): Promise<Devolucao[]> {
  const { data, error } = await sb
    .from('ag_devolucoes')
    .select(SELECT_DEVOLUCAO)
    .is('liberada_em', null)
    .order('data', { ascending: true })
    .order('id', { ascending: true })
    .limit(1000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as LinhaDevolucao[]).map(paraDevolucao);
}

export async function lerDevolucao(sb: SupabaseClient, id: number): Promise<Devolucao | null> {
  const { data, error } = await sb.from('ag_devolucoes').select(SELECT_DEVOLUCAO).eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? paraDevolucao(data as unknown as LinhaDevolucao) : null;
}

export interface NovaDevolucao {
  data: string;
  chave: string;
  agendamentoId: number | null;
  itens: { nItem: number; quantidade: number; unidade: string; motivo: string }[];
}

/**
 * Grava a devolução (chave secreta, depois de conferir o papel). Código e descrição vêm da NF-e no banco, não
 * da tela. Se os itens não gravarem, apaga o cabeçalho para não ficar devolução vazia.
 */
export async function gravarDevolucao(sb: SupabaseClient, nova: NovaDevolucao, usuario: { id: string; nome: string }): Promise<number> {
  const nota = await notaDevolucao(sb, nova.chave);
  if (!nota) throw new Error('NF-e não encontrada.');
  const porItem = new Map(nota.itens.map((i) => [i.nItem, i]));
  const vistos = new Set<number>();
  const itens = nova.itens.map((i) => {
    const doc = porItem.get(i.nItem);
    if (!doc) throw new Error(`O item ${i.nItem} não é desta NF-e.`);
    if (vistos.has(i.nItem)) throw new Error(`O item ${i.nItem} está repetido.`);
    vistos.add(i.nItem);
    return { n_item: i.nItem, codigo: doc.codigo, descricao: doc.descricao ?? `Item ${i.nItem}`, quantidade: i.quantidade, unidade: i.unidade, motivo: i.motivo };
  });
  const { data: cab, error } = await sb
    .from('ag_devolucoes')
    .insert({ data: nova.data, chave: nova.chave, agendamento_id: nova.agendamentoId, criado_por: usuario.id, usuario_nome: usuario.nome })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  const id = Number(cab.id);
  const { error: e2 } = await sb.from('ag_devolucoes_itens').insert(itens.map((i) => ({ ...i, devolucao_id: id })));
  if (e2) {
    await sb.from('ag_devolucoes').delete().eq('id', id);
    throw new Error(e2.message);
  }
  // Devolução nova (10/12/2026): avisa o Fiscal pelo sino. Se o aviso falhar, a devolução vale do mesmo jeito.
  const lista = itens.map((i) => `${descricaoCurta(i.descricao)} (${fmtQtd(i.quantidade)} ${i.unidade})`).join('; ');
  await notificarFiscais(
    sb,
    {
      tipo: 'devolucao_nova',
      titulo: `Devolução para liberar · NF ${nota.numero}`,
      texto: `${nota.emitenteNome ?? nota.emitenteFantasia ?? ''} · devolução de ${fmtData(nova.data)}: ${lista}. Registrada por ${usuario.nome}.`,
      link: `/fiscal/devolucoes?data=${nova.data}`,
    },
    usuario.id,
  ).catch((e) => console.error('Aviso de devolução nova não enviado:', e));
  return id;
}

/**
 * Marca ou desmarca Avaliado (analisada) ou Liberado (liberada) (chave secreta, depois de conferir o perfil).
 * Ordem (07/12/2026): só libera o que já foi avaliado, e só desmarca Avaliado se não estiver liberado. Devolve a devolução.
 */
export async function marcarDevolucao(sb: SupabaseClient, id: number, marca: MarcaDevolucao, valor: boolean, usuario: { id: string; nome: string }): Promise<Devolucao | null> {
  const atual = await lerDevolucao(sb, id);
  if (!atual) return null;
  if (marca === 'liberada' && valor && !atual.analisadaEm) throw new Error('Marque Avaliado antes de Liberado.');
  if (marca === 'analisada' && !valor && atual.liberadaEm) throw new Error('Desmarque Liberado antes de tirar o Avaliado.');
  const { data, error } = await sb
    .from('ag_devolucoes')
    .update(valor ? { [`${marca}_em`]: new Date().toISOString(), [`${marca}_por`]: usuario.id, [`${marca}_por_nome`]: usuario.nome } : { [`${marca}_em`]: null, [`${marca}_por`]: null, [`${marca}_por_nome`]: null })
    .eq('id', id)
    .select(SELECT_DEVOLUCAO)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const nova = data ? paraDevolucao(data as unknown as LinhaDevolucao) : null;
  // Liberado (07/12/2026): avisa os operadores do Agendamento pelo sino. Se o aviso falhar, a marcação vale do mesmo jeito.
  if (nova && marca === 'liberada' && valor && !atual.liberadaEm) {
    const itens = nova.itens.map((i) => `${descricaoCurta(i.descricao)} (${fmtQtd(i.quantidade)} ${i.unidade})`).join('; ');
    await notificarOperadores(
      sb,
      {
        tipo: 'devolucao_liberada',
        titulo: `Devolução liberada · NF ${nova.nf ?? '—'}`,
        texto: `${nova.fornecedor} · devolução de ${fmtData(nova.data)}: ${itens}. Liberada por ${usuario.nome}.`,
        link: `/agendamento/devolucoes?data=${nova.data}`,
      },
      usuario.id,
    ).catch((e) => console.error('Aviso de devolução liberada não enviado:', e));
  }
  return nova;
}
