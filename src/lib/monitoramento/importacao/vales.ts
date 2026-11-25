/**
 * Importação dos vales (itens 47 e 54), na filosofia da porta única: compara com o banco, grava SÓ o que
 * mudou (antes/depois), registra em `importacoes` (origem planilha_vales) e liga cada vale à operação do dia
 * pela PLACA (mesma placa na planilha diária). Vale apagado da aba sai do banco (aba lida vazia não remove).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Aviso } from '@/lib/monitoramento/dados/tipos';
import { placaChave, type Vale } from '@/lib/monitoramento/dados/vales';

type Linha = Omit<Vale, 'data'> & { data: string; id_carga: string | null };
const CAMPOS = ['seq', 'motorista', 'placa', 'ajudante', 'cliente', 'rota', 'status', 'motivo', 'tratativa', 'id_carga'] as const;
const chaveV = (l: { data: string; codigo: string; n: number }) => `${l.data}|${l.codigo}|${l.n}`;

export interface ResultadoVales {
  lidas: number;
  novas: number;
  alteradas: number;
  removidas: number;
  iguais: number;
  semOperacao: number;
  avisos: Aviso[];
  importacaoId: number | null;
}

async function emLotes<T>(itens: T[], tamanho: number, fn: (lote: T[]) => Promise<void>) {
  for (let i = 0; i < itens.length; i += tamanho) await fn(itens.slice(i, i + tamanho));
}

export async function importarVales(
  sb: SupabaseClient,
  lido: { vales: Vale[]; avisos: Aviso[]; lidos: string[] },
  args: { usuarioId: string; arquivoNome: string; previa?: boolean },
): Promise<ResultadoVales> {
  const avisos = [...lido.avisos];
  const dias = lido.lidos;
  // Operação do dia pela placa (~35 operações por dia: 20 dias por consulta, abaixo de 1.000 linhas).
  const opPorPlaca = new Map<string, string>();
  await emLotes(dias, 20, async (lote) => {
    const { data, error } = await sb.from('entregas').select('data,id_carga,veiculo').in('data', lote).limit(1000);
    if (error) throw new Error(error.message);
    for (const o of data ?? []) opPorPlaca.set(`${o.data}|${placaChave(o.veiculo)}`, o.id_carga);
  });
  const linhas: Linha[] = lido.vales.map((v) => ({ ...v, id_carga: opPorPlaca.get(`${v.data}|${placaChave(v.placa)}`) ?? null }));
  const semOperacao = linhas.filter((l) => !l.id_carga).length;

  const existentes = new Map<string, Linha>();
  await emLotes(dias, 10, async (lote) => {
    for (let de = 0; ; de += 1000) {
      const { data, error } = await sb.from('vales').select('data,codigo,n,seq,motorista,placa,ajudante,cliente,rota,status,motivo,tratativa,id_carga').in('data', lote).order('data').order('codigo').order('n').range(de, de + 999);
      if (error) throw new Error(error.message);
      for (const x of data ?? []) existentes.set(chaveV(x), x as Linha);
      if ((data ?? []).length < 1000) break;
    }
  });
  const gravar: Linha[] = [];
  const alteracoes: { tabela: string; chave: string; campos: { campo: string; antes: unknown; depois: unknown }[] }[] = [];
  let novas = 0, iguais = 0;
  const vistas = new Set<string>();
  for (const l of linhas) {
    const k = chaveV(l);
    vistas.add(k);
    const atual = existentes.get(k);
    if (!atual) {
      novas++;
      gravar.push(l);
      continue;
    }
    const campos = CAMPOS.filter((c) => (l[c] ?? null) !== (atual[c] ?? null)).map((c) => ({ campo: c, antes: atual[c], depois: l[c] }));
    if (!campos.length) {
      iguais++;
      continue;
    }
    alteracoes.push({ tabela: 'vales', chave: `${l.data} | vale ${l.codigo}${l.n > 1 ? ` (${l.n})` : ''}`, campos });
    gravar.push(l);
  }
  const diasComVales = new Set(linhas.map((l) => l.data));
  const remover = [...existentes.values()].filter((x) => diasComVales.has(x.data) && !vistas.has(chaveV(x)));
  for (const x of remover) alteracoes.push({ tabela: 'vales', chave: `${x.data} | vale ${x.codigo}`, campos: [{ campo: 'removido', antes: x.cliente, depois: 'saiu da planilha' }] });

  const resultado: ResultadoVales = { lidas: linhas.length, novas, alteradas: alteracoes.length - remover.length, removidas: remover.length, iguais, semOperacao, avisos, importacaoId: null };
  if (args.previa || (!gravar.length && !remover.length)) return resultado;

  const { data: imp, error: errImp } = await sb
    .from('importacoes')
    .insert({
      origem: 'planilha_vales',
      arquivo_nome: args.arquivoNome,
      usuario_id: args.usuarioId,
      linhas_lidas: linhas.length,
      linhas_novas: novas,
      linhas_atualizadas: alteracoes.length,
      linhas_rejeitadas: avisos.filter((a) => a.tipo === 'rejeitada').length,
      avisos,
      // Carga do histórico: sem antes/depois linha a linha (todas novas).
      alteracoes: alteracoes.length > 2000 ? alteracoes.slice(0, 2000) : alteracoes,
    })
    .select('id')
    .single();
  if (errImp || !imp) throw new Error(`Erro ao registrar a importação: ${errImp?.message}`);
  const agora = new Date().toISOString();
  await emLotes(gravar, 500, async (lote) => {
    const { error } = await sb.from('vales').upsert(lote.map((l) => ({ ...l, importacao_id: imp.id, atualizado_em: agora })), { onConflict: 'data,codigo,n' });
    if (error) throw new Error(`Erro ao gravar vales: ${error.message}`);
  });
  for (const x of remover) {
    const { error } = await sb.from('vales').delete().eq('data', x.data).eq('codigo', x.codigo).eq('n', x.n);
    if (error) throw new Error(`Erro ao remover vale: ${error.message}`);
  }
  return { ...resultado, importacaoId: imp.id };
}
