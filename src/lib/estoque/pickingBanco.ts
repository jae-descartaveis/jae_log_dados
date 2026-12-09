import type { SupabaseClient } from '@supabase/supabase-js';
import type { Galpao, NovaPosicao, PosicaoPicking } from './picking';
import type { PosicaoPortaPalete } from './planilha';
import { produtosDoBanco } from './produtoSig';

/** Leitura e gravação do Picking (07/12/2026, tabela est_picking, migração 0043). Só no servidor, com a chave secreta. */

interface Linha {
  id: number;
  galpao: number;
  rua: number;
  predio: number;
  nivel: number;
  apto: number;
  codigo: string | null;
  atualizado_em: string;
  usuario_nome: string;
}
const COLUNAS = 'id,galpao,rua,predio,nivel,apto,codigo,atualizado_em,usuario_nome';

/** Posições do galpão, em ordem de endereço, com os dados do produto da última coleta do SIG. */
export async function listarPicking(sb: SupabaseClient, galpao: Galpao): Promise<PosicaoPicking[]> {
  const { data, error } = await sb
    .from('est_picking')
    .select(COLUNAS)
    .eq('galpao', galpao)
    .order('rua')
    .order('predio')
    .order('nivel')
    .order('apto')
    .order('id')
    .limit(5000);
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as Linha[];
  const produtos = await produtosDoBanco(
    sb,
    linhas.map((l) => l.codigo).filter((c): c is string => !!c),
  );
  return linhas.map((l) => ({
    id: Number(l.id),
    galpao: l.galpao as Galpao,
    rua: l.rua,
    predio: l.predio,
    nivel: l.nivel,
    apto: l.apto,
    codigo: l.codigo,
    produto: l.codigo ? (produtos.get(l.codigo) ?? null) : null,
    atualizadoEm: l.atualizado_em,
    usuarioNome: l.usuario_nome,
  }));
}

/** Cria (id null) ou altera uma posição. Devolve o id. */
export async function gravarPosicao(sb: SupabaseClient, galpao: Galpao, id: number | null, p: NovaPosicao, usuario: { id: string; nome: string }): Promise<number> {
  const campos = { galpao, ...p, atualizado_em: new Date().toISOString(), atualizado_por: usuario.id, usuario_nome: usuario.nome };
  const q = id ? sb.from('est_picking').update(campos).eq('id', id).eq('galpao', galpao) : sb.from('est_picking').insert(campos);
  const { data, error } = await q.select('id').maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Posição não encontrada.');
  return Number(data.id);
}

export async function apagarPosicao(sb: SupabaseClient, id: number): Promise<boolean> {
  const { data, error } = await sb.from('est_picking').delete().eq('id', id).select('id');
  if (error) throw new Error(error.message);
  return !!data?.length;
}

/** Outras posições do galpão com o mesmo endereço (para avisar antes de gravar). */
export async function ocupantes(sb: SupabaseClient, galpao: Galpao, p: NovaPosicao, exceto: number | null): Promise<{ id: number; codigo: string | null }[]> {
  let q = sb.from('est_picking').select('id,codigo').eq('galpao', galpao).eq('rua', p.rua).eq('predio', p.predio).eq('nivel', p.nivel).eq('apto', p.apto);
  if (exceto) q = q.neq('id', exceto);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []).map((x) => ({ id: Number(x.id), codigo: x.codigo }));
}

/**
 * Importação da planilha do galpão (scripts/estoque/importar-picking.ts; a tela Importar saiu em 09/12/2026): troca TODAS as posições
 * do galpão pelas da planilha e registra a carga em est_importacoes. Se a planilha tem a aba PORTA PALETE
 * (portaPalete não nulo, 08/12/2026), troca também as posições de porta-palete do galpão; sem a aba, elas ficam como estão.
 */
export async function importarGalpao(
  sb: SupabaseClient,
  galpao: Galpao,
  linhas: NovaPosicao[],
  info: { arquivo: string; usuario: { id: string | null; nome: string }; avisos: string[]; portaPalete?: PosicaoPortaPalete[] | null },
) {
  const { error } = await sb.from('est_picking').delete().eq('galpao', galpao);
  if (error) throw new Error(`est_picking: ${error.message}`);
  const agora = new Date().toISOString();
  for (let i = 0; i < linhas.length; i += 1000) {
    const { error: e } = await sb
      .from('est_picking')
      .insert(linhas.slice(i, i + 1000).map((l) => ({ galpao, ...l, atualizado_em: agora, atualizado_por: info.usuario.id, usuario_nome: info.usuario.nome })));
    if (e) throw new Error(`est_picking: ${e.message}`);
  }
  const portaPalete = info.portaPalete ? await gravarPortaPalete(sb, galpao, info.portaPalete, info.usuario.nome) : null;
  await sb.from('est_importacoes').insert({ galpao, arquivo: info.arquivo, posicoes: linhas.length, avisos: info.avisos.slice(0, 500), usuario: info.usuario.nome });
  return { posicoes: linhas.length, portaPalete };
}

/** Troca as posições de porta-palete do galpão pelas da planilha. Devolve quantas gravou. */
export async function gravarPortaPalete(sb: SupabaseClient, galpao: Galpao, linhas: PosicaoPortaPalete[], usuarioNome: string): Promise<number> {
  const agora = new Date().toISOString();
  const { error: e1 } = await sb.from('est_porta_palete').delete().eq('galpao', galpao);
  if (e1) throw new Error(`est_porta_palete: ${e1.message}`);
  for (let i = 0; i < linhas.length; i += 1000) {
    const { error: e2 } = await sb
      .from('est_porta_palete')
      .insert(linhas.slice(i, i + 1000).map((l) => ({ galpao, ...l, atualizado_em: agora, usuario_nome: usuarioNome })));
    if (e2) throw new Error(`est_porta_palete: ${e2.message}`);
  }
  return linhas.length;
}

/** Posições de porta-palete do galpão (aba PORTA PALETE), com a descrição da última coleta do SIG. */
export async function listarPortaPalete(sb: SupabaseClient, galpao: Galpao) {
  const { data, error } = await sb.from('est_porta_palete').select('rua,predio,nivel,apto,codigo,status,lastro,altura,plt').eq('galpao', galpao).limit(5000);
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as (PosicaoPortaPalete & { lastro: number | null })[];
  const produtos = await produtosDoBanco(
    sb,
    linhas.map((l) => l.codigo).filter((c): c is string => !!c),
  );
  return linhas.map((l) => ({ ...l, descricao: l.codigo ? (produtos.get(l.codigo)?.descricao ?? null) : null }));
}
