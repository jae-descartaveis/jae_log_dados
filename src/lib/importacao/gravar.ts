/**
 * PORTA ÚNICA DE DADOS (REGRAS_DE_NEGOCIO §5).
 * Todo dado que entra no sistema passa por aqui: upload pela tela, script de carga
 * histórica e, no futuro, sincronização com Google Sheets.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Aviso, Devolucao, Entrega } from '@/lib/dados/tipos';
import { lerPlanilha, type Motivo } from './parser';

const LOTE = 500;

export interface Plano {
  entregas: Entrega[];
  devolucoes: Devolucao[];
  motivos: Motivo[];
  avisos: Aviso[];
  contagem: {
    entregas: { lidas: number; novas: number; atualizadas: number };
    devolucoes: { lidas: number; novas: number; atualizadas: number };
    rejeitadas: number;
  };
  datas: { primeira: string | null; ultima: string | null };
}

export interface ResultadoGravacao extends Plano {
  importacaoId: number;
}

/** Mantém a última ocorrência de cada chave (upsert não aceita chave repetida no mesmo lote). */
function semDuplicadas<T>(itens: T[], chave: (t: T) => string, aba: string, avisos: Aviso[]): T[] {
  const m = new Map<string, T>();
  for (const it of itens) {
    const k = chave(it);
    if (m.has(k)) avisos.push({ aba, linha: 0, tipo: 'duplicada', mensagem: `Registro repetido na planilha (${k}); vale a última linha.` });
    m.set(k, it);
  }
  return [...m.values()];
}

/** Chaves únicas no banco: entregas = data + id_carga; devoluções = data + nf + motivo. */
const CHAVE = { entregas: ['data', 'id_carga'], devolucoes: ['data', 'nf', 'motivo'] } as const;
const chaveE = (e: Entrega) => `${e.data}|${e.idCarga || `SEM-ID:${e.veiculo}:${e.rota}`}`;
const chaveD = (d: Devolucao) => `${d.data}|${d.nf}|${d.motivo}`;

async function chavesExistentes(sb: SupabaseClient, tabela: keyof typeof CHAVE, datas: string[]) {
  const existentes = new Set<string>();
  const cols = CHAVE[tabela];
  for (let i = 0; i < datas.length; i += 100) {
    const lote = datas.slice(i, i + 100);
    for (let de = 0; ; de += 1000) {
      const { data, error } = await sb.from(tabela).select(cols.join(',')).in('data', lote).range(de, de + 999);
      if (error) throw new Error(`Erro ao consultar ${tabela}: ${error.message}`);
      for (const r of data as unknown as Record<string, string>[]) existentes.add(cols.map((c) => r[c]).join('|'));
      if (!data || data.length < 1000) break;
    }
  }
  return existentes;
}

/** Lê a planilha e calcula o que vai acontecer, SEM gravar nada (usado na prévia). */
export async function planejarImportacao(sb: SupabaseClient, arquivo: Uint8Array): Promise<Plano> {
  const r = lerPlanilha(arquivo);
  const avisos = [...r.avisos];
  const entregas = semDuplicadas(r.entregas, chaveE, 'BASE_DIARIA', avisos);
  const devolucoes = semDuplicadas(r.devolucoes, chaveD, 'BASE DEV-REENT', avisos);

  const exE = await chavesExistentes(sb, 'entregas', [...new Set(entregas.map((e) => e.data))]);
  const exD = await chavesExistentes(sb, 'devolucoes', [...new Set(devolucoes.map((d) => d.data))]);
  const atuE = entregas.filter((e) => exE.has(chaveE(e))).length;
  const atuD = devolucoes.filter((d) => exD.has(chaveD(d))).length;
  const datas = [...entregas.map((e) => e.data), ...devolucoes.map((d) => d.data)].sort();

  return {
    entregas,
    devolucoes,
    motivos: r.motivos,
    avisos,
    contagem: {
      entregas: { lidas: entregas.length, novas: entregas.length - atuE, atualizadas: atuE },
      devolucoes: { lidas: devolucoes.length, novas: devolucoes.length - atuD, atualizadas: atuD },
      rejeitadas: avisos.filter((a) => a.tipo === 'rejeitada').length,
    },
    datas: { primeira: datas[0] ?? null, ultima: datas[datas.length - 1] ?? null },
  };
}

const linhaEntrega = (e: Entrega, importacaoId: number) => ({
  data: e.data,
  id_carga: e.idCarga || `SEM-ID:${e.veiculo}:${e.rota}`,
  veiculo: e.veiculo,
  motorista: e.motorista || null,
  motorista_empresa: e.complementos.motorista,
  ajudante: e.ajudante || null,
  ajudante_empresa: e.complementos.ajudante,
  ajudante2: e.ajudante2 || null,
  ajudante2_empresa: e.complementos.ajudante2,
  rota: e.rota,
  pedidos: e.pedidos,
  realizadas: e.realizadas,
  cancelamento: e.cancelamento,
  reentrega: e.reentrega,
  pendentes: e.pendentes,
  recebido_por: e.recebidoPor || null,
  status: e.status,
  importacao_id: importacaoId,
  atualizado_em: new Date().toISOString(),
});

const linhaDevolucao = (d: Devolucao, importacaoId: number) => ({
  data: d.data,
  nf: d.nf,
  valor_nf: d.valor,
  cliente: d.cliente || null,
  rota: d.rota || null,
  ajudantes: d.ajudantes || null,
  motorista: d.motorista || null,
  veiculo: d.veiculo || null,
  conferente: d.conferente || null,
  motivo: d.motivo,
  setor: d.setor || null,
  rca: d.rca || null,
  observacao: d.observacao || null,
  tratativa: d.tratativa,
  importacao_id: importacaoId,
  atualizado_em: new Date().toISOString(),
});

async function emLotes<T>(itens: T[], gravar: (lote: T[]) => PromiseLike<{ error: { message: string } | null }>, nome: string) {
  for (let i = 0; i < itens.length; i += LOTE) {
    const { error } = await gravar(itens.slice(i, i + LOTE));
    if (error) throw new Error(`Erro ao gravar ${nome}: ${error.message}`);
  }
}

/** Grava a planilha no banco (upsert) e registra a importação. */
export async function gravarImportacao(
  sb: SupabaseClient,
  args: { arquivo: Uint8Array; arquivoNome: string; usuarioId: string | null; origem: 'upload_xlsx' | 'google_sheets'; podeAtualizarMotivos: boolean },
): Promise<ResultadoGravacao> {
  const plano = await planejarImportacao(sb, args.arquivo);
  if (!plano.entregas.length && !plano.devolucoes.length) {
    throw new Error('Nenhuma operação ou devolução encontrada. Confira se a planilha tem as abas BASE_DIARIA e BASE DEV-REENT.');
  }
  if (plano.motivos.length && !args.podeAtualizarMotivos) {
    plano.avisos.push({ aba: 'MOTIVOS RETORNOS', linha: 0, tipo: 'permissao', mensagem: 'Catálogo de motivos não atualizado: apenas administradores alteram cadastros.' });
  }

  const { data: imp, error: errImp } = await sb
    .from('importacoes')
    .insert({
      origem: args.origem,
      arquivo_nome: args.arquivoNome,
      usuario_id: args.usuarioId,
      linhas_lidas: plano.contagem.entregas.lidas + plano.contagem.devolucoes.lidas,
      linhas_novas: plano.contagem.entregas.novas + plano.contagem.devolucoes.novas,
      linhas_atualizadas: plano.contagem.entregas.atualizadas + plano.contagem.devolucoes.atualizadas,
      linhas_rejeitadas: plano.contagem.rejeitadas,
      avisos: plano.avisos,
    })
    .select('id')
    .single();
  if (errImp || !imp) throw new Error(`Erro ao registrar a importação: ${errImp?.message}`);
  const id = imp.id as number;

  if (plano.motivos.length && args.podeAtualizarMotivos) {
    await emLotes(plano.motivos, (l) => sb.from('motivos').upsert(l, { onConflict: 'descricao' }), 'motivos');
  }
  await emLotes(plano.entregas.map((e) => linhaEntrega(e, id)), (l) => sb.from('entregas').upsert(l, { onConflict: CHAVE.entregas.join(',') }), 'entregas');
  await emLotes(plano.devolucoes.map((d) => linhaDevolucao(d, id)), (l) => sb.from('devolucoes').upsert(l, { onConflict: CHAVE.devolucoes.join(',') }), 'devoluções');

  return { ...plano, importacaoId: id };
}
