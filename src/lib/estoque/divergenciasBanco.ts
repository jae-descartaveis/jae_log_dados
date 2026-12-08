import type { SupabaseClient } from '@supabase/supabase-js';
import type { Comparacao, Divergencia, ProdutoWmsDiv, SituacaoDivergencia, TipoDivergencia } from './divergencias';
import { lerWmsEGravar } from './palletsBanco';
import type { Galpao } from './picking';
import { produtosDoBanco } from './produtoSig';
import { criarEnderecoWms } from './wmsEnderecos';

/**
 * Divergências Picking (planilha) × WMS (08/12/2026, migração 0047). Só no servidor, com a chave secreta.
 *
 * Comparar (botão, nunca automático): lê o WMS de novo (a mesma leitura do Mapa de pallets) e confronta com
 * est_picking, posição a posição:
 *   - endereço do Picking fora do cadastro do WMS → nao_existe;
 *   - Picking disponível e o WMS com saldo no endereço → disponivel_ocupado;
 *   - Picking com produto e o endereço vazio no WMS → sem_saldo;
 *   - Picking com produto que não está entre os do WMS no endereço → produto_diferente
 *     (o WMS ter o produto da planilha junto com outros não é divergência);
 *   - endereço de nível 0 com saldo no WMS e sem posição no Picking → so_wms.
 * Cada divergência tem uma assinatura (tipo, endereço, código da planilha, códigos do WMS). Na comparação seguinte:
 * as abertas são refeitas; as decididas "planilha certa" que continuam iguais ficam como estão (esperando a
 * correção no WMS) e as que sumiram viram "resolvida".
 */

type Chave = string;
const chave = (r: number, p: number, n: number, a: number): Chave => `${r}-${p}-${n}-${a}`;

interface Atual {
  tipo: TipoDivergencia;
  rua: number;
  predio: number;
  nivel: number;
  apto: number;
  pickingId: number | null;
  planilhaCodigo: string | null;
  wms: ProdutoWmsDiv[];
  assinatura: string;
}

async function todas<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta(de, de + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

export async function compararGalpao(sb: SupabaseClient, galpao: Galpao, por: string): Promise<Comparacao> {
  const { mapa, produtos } = await lerWmsEGravar(sb, galpao, por, 'tela');
  const existe = new Set(mapa.resumo.mapa.map((x) => chave(x[0], x[1], x[2], x[3])));
  const wms = new Map<Chave, ProdutoWmsDiv[]>();
  for (const p of produtos) {
    if (p.saldo <= 0) continue;
    const k = chave(p.rua, p.predio, p.nivel, p.apto);
    const l = wms.get(k) ?? [];
    const igual = l.find((x) => x.codigo === p.codigo);
    if (igual) igual.saldo += p.saldo;
    else l.push({ codigo: p.codigo, descricao: p.descricao, saldo: p.saldo, um: p.um });
    wms.set(k, l);
  }
  for (const l of wms.values()) l.sort((a, b) => b.saldo - a.saldo);

  const picking = await todas<{ id: number; rua: number; predio: number; nivel: number; apto: number; codigo: string | null }>((de, ate) =>
    sb.from('est_picking').select('id,rua,predio,nivel,apto,codigo').eq('galpao', galpao).order('id').range(de, ate),
  );

  const atuais: Atual[] = [];
  const nova = (tipo: TipoDivergencia, e: { rua: number; predio: number; nivel: number; apto: number }, pickingId: number | null, planilhaCodigo: string | null) => {
    const w = wms.get(chave(e.rua, e.predio, e.nivel, e.apto)) ?? [];
    const assinatura = [tipo, chave(e.rua, e.predio, e.nivel, e.apto), planilhaCodigo ?? '', w.map((x) => x.codigo).sort().join(',')].join('|');
    atuais.push({ tipo, rua: e.rua, predio: e.predio, nivel: e.nivel, apto: e.apto, pickingId, planilhaCodigo, wms: w, assinatura });
  };
  const noPicking = new Set<Chave>();
  for (const p of picking) {
    const k = chave(p.rua, p.predio, p.nivel, p.apto);
    noPicking.add(k);
    const w = wms.get(k) ?? [];
    if (!existe.has(k)) nova('nao_existe', p, p.id, p.codigo);
    else if (!p.codigo) {
      if (w.length) nova('disponivel_ocupado', p, p.id, null);
    } else if (!w.length) nova('sem_saldo', p, p.id, p.codigo);
    else if (!w.some((x) => x.codigo === p.codigo)) nova('produto_diferente', p, p.id, p.codigo);
  }
  for (const [k, w] of wms) {
    const [rua, predio, nivel, apto] = k.split('-').map(Number);
    if (nivel === 0 && w.length && !noPicking.has(k)) nova('so_wms', { rua, predio, nivel, apto }, null, null);
  }
  // Duas posições iguais no Picking (REPETIDO) geram a mesma assinatura: fica uma.
  const unicas = [...new Map(atuais.map((x) => [x.assinatura, x])).values()];

  const decididas = await todas<{ id: number; assinatura: string }>((de, ate) =>
    sb.from('est_divergencias').select('id,assinatura').eq('galpao', galpao).eq('situacao', 'planilha').order('id').range(de, ate),
  );
  const porAssinatura = new Map(decididas.map((d) => [d.assinatura, d.id]));
  const atuaisAss = new Set(unicas.map((x) => x.assinatura));
  const continuam = decididas.filter((d) => atuaisAss.has(d.assinatura)).map((d) => d.id);
  const sumiram = decididas.filter((d) => !atuaisAss.has(d.assinatura)).map((d) => d.id);
  const abertas = unicas.filter((x) => !porAssinatura.has(x.assinatura));

  const porTipo: Partial<Record<TipoDivergencia, number>> = {};
  for (const x of abertas) porTipo[x.tipo] = (porTipo[x.tipo] ?? 0) + 1;
  const resumo: Comparacao['resumo'] = { abertas: abertas.length, aguardandoWms: continuam.length, resolvidas: sumiram.length, porTipo, wmsLidoEm: mapa.lidoEm };
  const { data: comp, error: e0 } = await sb.from('est_comparacoes').insert({ galpao, por, resumo }).select('id,em').single();
  if (e0) throw new Error(e0.message);
  const agora = new Date().toISOString();

  const { error: e1 } = await sb.from('est_divergencias').delete().eq('galpao', galpao).eq('situacao', 'aberta');
  if (e1) throw new Error(e1.message);
  for (let i = 0; i < abertas.length; i += 500) {
    const { error } = await sb.from('est_divergencias').insert(
      abertas.slice(i, i + 500).map((x) => ({
        galpao,
        comparacao_id: comp.id,
        tipo: x.tipo,
        rua: x.rua,
        predio: x.predio,
        nivel: x.nivel,
        apto: x.apto,
        picking_id: x.pickingId,
        planilha_codigo: x.planilhaCodigo,
        wms: x.wms,
        assinatura: x.assinatura,
        visto_em: agora,
      })),
    );
    if (error) throw new Error(error.message);
  }
  for (let i = 0; i < continuam.length; i += 500) {
    const { error } = await sb.from('est_divergencias').update({ visto_em: agora, comparacao_id: comp.id }).in('id', continuam.slice(i, i + 500));
    if (error) throw new Error(error.message);
  }
  for (let i = 0; i < sumiram.length; i += 500) {
    const { error } = await sb.from('est_divergencias').update({ situacao: 'resolvida', visto_em: agora }).in('id', sumiram.slice(i, i + 500));
    if (error) throw new Error(error.message);
  }
  return { id: Number(comp.id), galpao, em: comp.em as string, por, resumo };
}

interface LinhaDiv {
  id: number;
  galpao: number;
  tipo: TipoDivergencia;
  rua: number;
  predio: number;
  nivel: number;
  apto: number;
  picking_id: number | null;
  planilha_codigo: string | null;
  wms: ProdutoWmsDiv[];
  situacao: SituacaoDivergencia;
  criado_em: string;
  visto_em: string;
  decidido_em: string | null;
  decidido_por: string | null;
  wms_escolhido: string | null;
  acao: string | null;
}

/** Divergências de um galpão ou de todos (galpao null), com a última comparação de cada galpão. */
export async function listarDivergencias(sb: SupabaseClient, galpao: Galpao | null): Promise<{ comparacoes: Comparacao[]; divergencias: Divergencia[] }> {
  const galpoes: Galpao[] = galpao ? [galpao] : [85, 101, 661];
  const [comps, linhas] = await Promise.all([
    Promise.all(galpoes.map((g) => sb.from('est_comparacoes').select('id,galpao,em,por,resumo').eq('galpao', g).order('em', { ascending: false }).limit(1).maybeSingle())),
    todas<LinhaDiv>((de, ate) =>
      sb.from('est_divergencias').select('*').in('galpao', galpoes).order('galpao').order('rua').order('predio').order('nivel').order('apto').order('id').range(de, ate),
    ),
  ]);
  const erro = comps.find((c) => c.error);
  if (erro?.error) throw new Error(erro.error.message);
  const produtos = await produtosDoBanco(
    sb,
    linhas.map((l) => l.planilha_codigo).filter((c): c is string => !!c),
  );
  return {
    comparacoes: comps
      .map((c) => c.data)
      .filter((c): c is NonNullable<typeof c> => !!c)
      .map((c) => ({ id: Number(c.id), galpao: c.galpao as Galpao, em: c.em as string, por: (c.por as string | null) ?? null, resumo: c.resumo as Comparacao['resumo'] })),
    divergencias: linhas.map((l) => ({
      id: Number(l.id),
      galpao: l.galpao as Galpao,
      tipo: l.tipo,
      rua: l.rua,
      predio: l.predio,
      nivel: l.nivel,
      apto: l.apto,
      pickingId: l.picking_id === null ? null : Number(l.picking_id),
      planilhaCodigo: l.planilha_codigo,
      planilhaDescricao: l.planilha_codigo ? (produtos.get(l.planilha_codigo)?.descricao ?? null) : null,
      wms: l.wms ?? [],
      situacao: l.situacao,
      criadoEm: l.criado_em,
      vistoEm: l.visto_em,
      decididoEm: l.decidido_em,
      decididoPor: l.decidido_por,
      wmsEscolhido: l.wms_escolhido,
      acao: l.acao,
    })),
  };
}

/**
 * "Criar no WMS" (08/12/2026): cria no cadastro do WMS o endereço que a planilha tem e o WMS não (só divergência
 * nao_existe, aberta ou já decidida como "planilha certa"). Depois, a divergência fica resolvida.
 */
export async function criarNoWms(sb: SupabaseClient, id: number, usuario: { nome: string }): Promise<'criado' | 'ja_existia'> {
  const { data: d, error } = await sb.from('est_divergencias').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!d) throw new Error('Divergência não encontrada.');
  const l = d as LinhaDiv;
  if (l.tipo !== 'nao_existe') throw new Error('Só endereço que não existe no WMS pode ser criado.');
  if (l.situacao !== 'aberta' && l.situacao !== 'planilha') throw new Error('Esta divergência já foi resolvida.');
  const r = await criarEnderecoWms(sb, l.galpao as Galpao, l);
  const { error: e2 } = await sb
    .from('est_divergencias')
    .update({ situacao: 'resolvida', acao: 'criado_wms', decidido_em: new Date().toISOString(), decidido_por: usuario.nome })
    .eq('id', id);
  if (e2) throw new Error(e2.message);
  return r;
}

/**
 * Decisão de uma divergência aberta. "planilha": a planilha está certa (fica esperando a correção no WMS; a gravação
 * no WMS ainda não existe). "wms": o WMS está certo e o Picking é corrigido na hora (ver EFEITO_WMS).
 */
export async function decidir(
  sb: SupabaseClient,
  id: number,
  decisao: 'planilha' | 'wms',
  usuario: { id: string; nome: string },
  codigoWms: string | null,
): Promise<void> {
  const { data: d, error } = await sb.from('est_divergencias').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!d) throw new Error('Divergência não encontrada.');
  const l = d as LinhaDiv;
  if (l.situacao !== 'aberta') throw new Error('Esta divergência já foi decidida.');
  let escolhido: string | null = null;
  if (decisao === 'wms') {
    const precisaCodigo = l.tipo === 'produto_diferente' || l.tipo === 'disponivel_ocupado' || l.tipo === 'so_wms';
    if (precisaCodigo) {
      escolhido = codigoWms ?? l.wms[0]?.codigo ?? null;
      if (!escolhido || !l.wms.some((x) => x.codigo === escolhido)) throw new Error('Escolha um dos produtos que o WMS tem no endereço.');
    }
    const quem = { atualizado_em: new Date().toISOString(), atualizado_por: usuario.id, usuario_nome: usuario.nome };
    if (l.tipo === 'so_wms') {
      const { error: e } = await sb.from('est_picking').insert({ galpao: l.galpao, rua: l.rua, predio: l.predio, nivel: l.nivel, apto: l.apto, codigo: escolhido, ...quem });
      if (e) throw new Error(e.message);
    } else {
      if (!l.picking_id) throw new Error('A divergência não tem a posição do Picking.');
      const q =
        l.tipo === 'nao_existe'
          ? sb.from('est_picking').delete().eq('id', l.picking_id)
          : sb
              .from('est_picking')
              .update({ codigo: l.tipo === 'sem_saldo' ? null : escolhido, ...quem })
              .eq('id', l.picking_id);
      const { data: alterada, error: e } = await q.select('id');
      if (e) throw new Error(e.message);
      if (!alterada?.length) throw new Error('A posição do Picking mudou desde a comparação. Compare de novo.');
    }
  }
  const { error: e2 } = await sb
    .from('est_divergencias')
    .update({ situacao: decisao, decidido_em: new Date().toISOString(), decidido_por: usuario.nome, wms_escolhido: escolhido })
    .eq('id', id)
    .eq('situacao', 'aberta');
  if (e2) throw new Error(e2.message);
}
