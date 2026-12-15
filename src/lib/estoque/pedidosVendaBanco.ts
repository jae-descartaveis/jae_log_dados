import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getNexus } from '@/lib/agendamento/wms';
import { hojeSP, somarDias } from '@/lib/agendamento/regras';
import { paraTela, type ItemPv, type PedidoPv, type RespostaPedidos } from './pedidosVenda';

/**
 * Pedido de venda do Estoque (15/12/2026), só no servidor. Dados unificados, sem fonte nova:
 *  - pedidos e itens: rota WMS_MOV_PEDVENDA do WMS, pelo mesmo cliente e login dos outros robôs (getNexus, ag_wms_token);
 *  - grupo de cada produto: cp_produtos, que a coleta do Compras já traz do SIG 2 vezes ao dia (nenhuma consulta ao SIG
 *    aqui);
 *  - uma cópia por dia de emissão (est_pv_leituras), a mesma para todos os usuários: o WMS é lido no máximo uma vez por
 *    minuto, e só enquanto alguém está com a tela aberta. Dia passado não é relido sozinho.
 */

/** A cópia de hoje e de ontem é renovada se tiver mais que isto. */
const VALIDADE_MS = 55_000;
/** Cópias guardadas: as mais antigas que isto são apagadas a cada gravação. */
const GUARDA_DIAS = 60;

const txt = (v: unknown) => String(v ?? '').trim();
const dataBr = (dia: string) => dia.split('-').reverse().join('/');
/** "15/12/2026" → "2026-12-15"; vazio ou "  /  /    " → null. */
const dataIso = (v: unknown) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(txt(v));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

/** Arruma a resposta do WMS (campos em minúsculas, datas em DD/MM/AAAA, item vazio = não separado). */
export function arrumar(lista: unknown): PedidoPv[] {
  if (!Array.isArray(lista)) return [];
  return (lista as Record<string, unknown>[]).map((p) => ({
    pedido: txt(p.pedido),
    carga: txt(p.carga).replace(/^0+(?=\d)/, ''),
    codCliente: txt(p.cod_cliente),
    cliente: txt(p.nome_cliente),
    transportadora: txt(p.nome_transp),
    emissao: dataIso(p.emissao) ?? '',
    itens: (Array.isArray(p.items) ? (p.items as Record<string, unknown>[]) : []).map((i): ItemPv => {
      const usuario = txt(i.user_separacao);
      const data = dataIso(i.data_separacao);
      const hora = /^\d{2}:\d{2}/.exec(txt(i.hora_separacao))?.[0] ?? '00:00';
      return {
        item: txt(i.item),
        sku: txt(i.sku),
        descricao: txt(i.descricao),
        qtde: Number(i.qtde) || 0,
        valor: Number(i.v_total) || 0,
        separadoPor: usuario || null,
        separadoEm: usuario && data ? `${data} ${hora}` : null,
      };
    }),
  }));
}

/**
 * Lê o dia no WMS. Só regrava os pedidos (cerca de 275 KB por dia) quando o conteúdo mudou (assinatura sha1); se nada
 * mudou, anota só a hora da leitura.
 */
async function lerDoWms(sb: SupabaseClient, dia: string, usuarioNome: string, assinaturaAnterior: string | null) {
  const bruto = await getNexus(sb, 'WMS_MOV_PEDVENDA', { dataDe: dataBr(dia), dataAte: dataBr(dia) }, { modo: 'tela', limiteMs: 25_000 });
  const pedidos = arrumar(bruto);
  const assinatura = createHash('sha1').update(JSON.stringify(pedidos)).digest('hex');
  const lidoEm = new Date().toISOString();
  const mudou = assinatura !== assinaturaAnterior;
  const { error } = mudou
    ? await sb.from('est_pv_leituras').upsert({ dia, lido_em: lidoEm, alterado_em: lidoEm, assinatura, usuario_nome: usuarioNome, pedidos })
    : await sb.from('est_pv_leituras').update({ lido_em: lidoEm, usuario_nome: usuarioNome }).eq('dia', dia);
  if (error) throw new Error(/est_pv_leituras/.test(error.message) ? 'Falta rodar a migração 0072 (Pedido de venda) no banco.' : error.message);
  if (mudou) await sb.from('est_pv_leituras').delete().lt('dia', somarDias(hojeSP(), -GUARDA_DIAS));
  return { pedidos, lidoEm, mudou };
}

/** Grupos do SIG que contam como papelaria (padrão: 125 PAPELARIA, enquanto a 0072 não roda). */
export async function lerGruposPapelaria(sb: SupabaseClient): Promise<number[]> {
  const { data, error } = await sb.from('est_pv_parametros').select('grupos_papelaria').eq('id', 1).maybeSingle();
  if (error || !data) return [125];
  return (data.grupos_papelaria as number[]) ?? [125];
}

export async function gravarGruposPapelaria(sb: SupabaseClient, grupos: number[], usuarioNome: string): Promise<void> {
  const { error } = await sb
    .from('est_pv_parametros')
    .upsert({ id: 1, grupos_papelaria: grupos, atualizado_em: new Date().toISOString(), usuario_nome: usuarioNome });
  if (error) throw new Error(/est_pv_parametros/.test(error.message) ? 'Falta rodar a migração 0072 (Pedido de venda) no banco.' : error.message);
}

/** Grupos do SIG com quantos produtos cada um tem (cp_grupos e cp_produtos do Compras), para escolher os de papelaria. */
export async function listarGrupos(sb: SupabaseClient): Promise<{ codigo: number; descricao: string; produtos: number }[]> {
  const [{ data: grupos, error: e1 }, { data: prods, error: e2 }] = await Promise.all([
    sb.from('cp_grupos').select('codigo, descricao').order('codigo'),
    sb.from('cp_produtos').select('grupo').limit(50_000),
  ]);
  if (e1) throw new Error(e1.message);
  if (e2) throw new Error(e2.message);
  const conta = new Map<number, number>();
  for (const p of prods ?? []) conta.set(Number(p.grupo), (conta.get(Number(p.grupo)) ?? 0) + 1);
  return (grupos ?? []).map((g) => ({ codigo: Number(g.codigo), descricao: txt(g.descricao), produtos: conta.get(Number(g.codigo)) ?? 0 })).filter((g) => g.produtos > 0);
}

/**
 * Pedidos do dia de emissão para a tela. Hoje e ontem: renova a cópia se passou de 55 s (ou se atualizar). Dia mais
 * antigo: só lê do WMS se não há cópia ou se atualizar. Se o WMS falha e existe cópia, devolve a cópia com um aviso.
 * Consumo mínimo: a tela manda a versão que já tem; se nada mudou (nem os pedidos nem os grupos de papelaria), a
 * resposta vem sem os pedidos (semMudanca).
 */
export async function pedidosDoDia(
  sb: SupabaseClient,
  dia: string,
  opcoes: { atualizar?: boolean; usuarioNome: string; versao?: string | null },
): Promise<RespostaPedidos> {
  const hoje = hojeSP();
  const { data: copia, error } = await sb.from('est_pv_leituras').select('lido_em, alterado_em, assinatura').eq('dia', dia).maybeSingle();
  if (error && !/est_pv_leituras/.test(error.message)) throw new Error(error.message);
  let lidoEm = (copia?.lido_em as string | undefined) ?? null;
  let alteradoEm = (copia?.alterado_em as string | undefined) ?? null;
  let pedidos: PedidoPv[] | null = null;
  let aviso = '';
  const recente = dia >= somarDias(hoje, -1) && dia <= hoje;
  const velha = !lidoEm || Date.now() - new Date(lidoEm).getTime() > VALIDADE_MS;
  if (dia <= hoje && (!copia || opcoes.atualizar || (recente && velha))) {
    try {
      const r = await lerDoWms(sb, dia, opcoes.usuarioNome, (copia?.assinatura as string | undefined) ?? null);
      lidoEm = r.lidoEm;
      pedidos = r.pedidos;
      if (r.mudou) alteradoEm = r.lidoEm;
    } catch (e) {
      if (!copia) throw e;
      aviso = `O WMS não respondeu (${e instanceof Error ? e.message : e}); mostrando a leitura anterior.`;
    }
  }
  const gruposPapelaria = await lerGruposPapelaria(sb);
  const versao = `${alteradoEm ?? ''}|${gruposPapelaria.join(',')}`;
  if (opcoes.versao && opcoes.versao === versao) return { dia, lidoEm, versao, semMudanca: true, pedidos: [], gruposPapelaria, aviso };
  if (!pedidos && copia) {
    const { data, error: e2 } = await sb.from('est_pv_leituras').select('pedidos').eq('dia', dia).maybeSingle();
    if (e2) throw new Error(e2.message);
    pedidos = (data?.pedidos as PedidoPv[] | undefined) ?? [];
  }
  const lista = pedidos ?? [];
  const skus = [...new Set(lista.flatMap((p) => p.itens.map((i) => i.sku)).filter(Boolean))];
  const grupoDe = await gruposDosProdutos(sb, skus);
  const pap = new Set(gruposPapelaria);
  return { dia, lidoEm, versao, semMudanca: false, pedidos: lista.map((p) => paraTela(p, grupoDe, pap)), gruposPapelaria, aviso };
}

/** Grupo de cada código no cadastro coletado do SIG (cp_produtos), em lotes para não estourar o endereço da consulta. */
async function gruposDosProdutos(sb: SupabaseClient, skus: string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  for (let i = 0; i < skus.length; i += 400) {
    const { data, error } = await sb.from('cp_produtos').select('codigo, grupo').in('codigo', skus.slice(i, i + 400));
    if (error) throw new Error(`cp_produtos: ${error.message}`);
    for (const x of data ?? []) m.set(String(x.codigo), Number(x.grupo));
  }
  return m;
}
