/**
 * PORTA ÚNICA DE DADOS (REGRAS_DE_NEGOCIO §5).
 * Todo dado que entra no sistema passa por aqui: upload pela tela, script de carga
 * histórica e, no futuro, sincronização com Google Sheets.
 *
 * Reimportação (REGRAS §8, decisão 9): compara campo a campo com o banco e grava SÓ
 * o que é novo ou diferente. Linhas iguais não são tocadas. Cada alteração fica
 * registrada com o valor antes e depois.
 */
import { corrigirIdsRepetidos, idsCandidatos, type ContextoIds } from './ids-repetidos';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Aviso, Devolucao, Entrega } from '@/lib/monitoramento/dados/tipos';
import { lerPlanilha, type Motivo } from './parser';

const LOTE = 500;

type Valor = string | number | boolean | null;
type Linha = Record<string, Valor>;
type Tabela = 'entregas' | 'devolucoes';

export interface Alteracao {
  tabela: Tabela;
  chave: string; // "2026-11-16 | 1192748" ou "2026-11-16 | NF 975461"
  campos: { campo: string; antes: Valor; depois: Valor }[];
}

interface Contagem {
  lidas: number;
  novas: number;
  alteradas: number;
  iguais: number;
}

export interface Plano {
  motivos: Motivo[];
  avisos: Aviso[];
  alteracoes: Alteracao[];
  contagem: { entregas: Contagem; devolucoes: Contagem; rejeitadas: number };
  datas: { primeira: string | null; ultima: string | null };
  /** Só as linhas novas ou alteradas, prontas para gravar. */
  gravar: { entregas: Linha[]; devolucoes: Linha[] };
}

export interface ResultadoGravacao extends Plano {
  importacaoId: number | null; // null quando nada mudou e não foi registrado
}

// ------------------------------------------------------------------ mapeamento para o banco
/** Chaves únicas no banco: entregas = data + id_carga; devoluções = data + nf (uma NF = um motivo). */
const CHAVE: Record<Tabela, string[]> = { entregas: ['data', 'id_carga'], devolucoes: ['data', 'nf'] };

const linhaEntrega = (e: Entrega): Linha => ({
  data: e.data,
  id_carga: e.idCarga || `SEM-ID:${e.veiculo}:${e.rota}`,
  veiculo: e.veiculo,
  motorista: e.motorista || null,
  motorista_transportadora: e.transportadoras.motorista,
  ajudante: e.ajudante || null,
  ajudante_transportadora: e.transportadoras.ajudante,
  ajudante2: e.ajudante2 || null,
  ajudante2_transportadora: e.transportadoras.ajudante2,
  rota: e.rota,
  pedidos: e.pedidos,
  realizadas: e.realizadas,
  cancelamento: e.cancelamento,
  reentrega: e.reentrega,
  pendentes: e.pendentes,
  recebido_por: e.recebidoPor || null,
  status: e.status,
});

const linhaDevolucao = (d: Devolucao): Linha => ({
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
});

const chaveDe = (t: Tabela, l: Linha) => CHAVE[t].map((c) => String(l[c])).join('|');
const rotuloChave = (t: Tabela, l: Linha) => (t === 'entregas' ? `${l.data} | ID ${l.id_carga}` : `${l.data} | NF ${l.nf}`);

/** Normaliza para comparar: vazio = null; números com 2 casas. */
const norm = (v: Valor | undefined) => (v === null || v === undefined || v === '' ? '' : typeof v === 'number' ? (Math.round(v * 100) / 100).toString() : String(v));

// ------------------------------------------------------------------ consultas
async function existentes(sb: SupabaseClient, tabela: Tabela, campos: string[], datas: string[]) {
  const m = new Map<string, Linha>();
  for (let i = 0; i < datas.length; i += 100) {
    const lote = datas.slice(i, i + 100);
    for (let de = 0; ; de += 1000) {
      const { data, error } = await sb.from(tabela).select(campos.join(',')).in('data', lote).order('id').range(de, de + 999);
      if (error) throw new Error(`Erro ao consultar ${tabela}: ${error.message}`);
      for (const r of data as unknown as Linha[]) m.set(chaveDe(tabela, r), r);
      if (!data || data.length < 1000) break;
    }
  }
  return m;
}

function comparar(tabela: Tabela, linhas: Linha[], banco: Map<string, Linha>, alteracoes: Alteracao[]) {
  const gravar: Linha[] = [];
  const c: Contagem = { lidas: linhas.length, novas: 0, alteradas: 0, iguais: 0 };
  for (const l of linhas) {
    const atual = banco.get(chaveDe(tabela, l));
    if (!atual) {
      c.novas++;
      gravar.push(l);
      continue;
    }
    // Campo vazio na planilha nova NÃO apaga o que o banco já tem (ex.: a planilha ENTREGAS
    // de 2026 não traz placa/motorista; os dias que vieram da planilha diária mantêm esses dados).
    const mesclada: Linha = { ...l };
    for (const k of Object.keys(mesclada)) if (norm(mesclada[k]) === '' && norm(atual[k]) !== '') mesclada[k] = atual[k];
    const campos = Object.keys(mesclada)
      .filter((k) => norm(mesclada[k]) !== norm(atual[k]))
      .map((k) => ({ campo: k, antes: atual[k] ?? null, depois: mesclada[k] }));
    if (campos.length) {
      c.alteradas++;
      gravar.push(mesclada);
      alteracoes.push({ tabela, chave: rotuloChave(tabela, l), campos });
    } else c.iguais++;
  }
  return { gravar, c };
}

// ------------------------------------------------------------------ planejar e gravar
/** Lê a planilha e calcula o que vai mudar, SEM gravar nada (usado na prévia). */
export interface OpcoesPlano {
  /** Planilha "diária" (uma aba por dia) para preencher histórico: grava só operações de datas que ainda não existem
   *  no banco. Nos dias que já existem, vale o que veio do dashboard Excel (decisão do usuário, 18/11/2026). */
  apenasDatasNovas?: boolean;
  /** Ignora operações antes desta data (AAAA-MM-DD). */
  aPartirDe?: string;
}

export async function planejarImportacao(sb: SupabaseClient, arquivo: Uint8Array, opcoes: OpcoesPlano = {}): Promise<Plano> {
  const r = lerPlanilha(arquivo);
  const avisos = [...r.avisos];

  // Entregas: ID repetido no mesmo dia com dados diferentes = erro de digitação; a linha a mais
  // recebe o número que "pulou" na sequência (REGRAS, regra 49). Consulta o banco (IDs já usados,
  // operações já corrigidas) e os romaneios do Fusion (quem é o dono do ID original).
  const candidatos = idsCandidatos(r.entregas);
  const ctxIds: ContextoIds = { usados: new Set(r.entregas.map((e) => e.idCarga)), pedidosNoFusion: new Map(), jaGravadas: new Map() };
  if (candidatos.length) {
    const [noBanco, ped] = await Promise.all([
      sb.from('entregas').select('data,id_carga,veiculo,rota').in('id_carga', candidatos),
      sb.from('pedidos').select('data,id_carga').in('id_carga', candidatos).limit(5000),
    ]);
    if (noBanco.error) throw new Error(`Erro ao consultar IDs de carga: ${noBanco.error.message}`);
    for (const o of noBanco.data ?? []) {
      ctxIds.usados.add(o.id_carga);
      ctxIds.jaGravadas.set(`${o.data}|${o.id_carga}`, `${o.veiculo}|${o.rota}`);
    }
    for (const p of ped.data ?? []) {
      const k = `${p.data}|${p.id_carga}`;
      ctxIds.pedidosNoFusion.set(k, (ctxIds.pedidosNoFusion.get(k) ?? 0) + 1);
    }
  }
  const corrigidas = corrigirIdsRepetidos(r.entregas, ctxIds);
  avisos.push(...corrigidas.avisos);

  const mE = new Map<string, Linha>();
  for (const e of corrigidas.entregas) {
    const l = linhaEntrega(e);
    const k = chaveDe('entregas', l);
    if (mE.has(k)) avisos.push({ aba: 'BASE_DIARIA', linha: 0, tipo: 'duplicada', mensagem: `ID ${l.id_carga} repetido em ${l.data}; vale a última linha.` });
    mE.set(k, l);
  }
  // Devoluções: NF repetida no mesmo dia é erro de preenchimento -> vale a PRIMEIRA linha (REGRAS §8, decisão 1).
  const mD = new Map<string, Linha>();
  for (const d of r.devolucoes) {
    const l = linhaDevolucao(d);
    const k = chaveDe('devolucoes', l);
    const primeira = mD.get(k);
    if (primeira) {
      avisos.push({
        aba: 'BASE DEV-REENT', linha: 0, tipo: 'duplicada',
        mensagem: `NF ${l.nf} repetida em ${l.data} com outro motivo ("${l.motivo}"); mantida a primeira linha ("${primeira.motivo}").`,
      });
      continue;
    }
    mD.set(k, l);
  }
  let linhasE = [...mE.values()];
  if (opcoes.aPartirDe) {
    const antes = linhasE.filter((l) => String(l.data) < opcoes.aPartirDe!).length;
    linhasE = linhasE.filter((l) => String(l.data) >= opcoes.aPartirDe!);
    if (antes) avisos.push({ aba: 'operações', linha: 0, tipo: 'informativo', mensagem: `${antes} operação(ões) antes de ${opcoes.aPartirDe} ignorada(s).` });
  }
  if (opcoes.apenasDatasNovas && linhasE.length) {
    const datas = [...new Set(linhasE.map((l) => String(l.data)))];
    // Paginado: o Supabase devolve no máximo 1.000 linhas por consulta.
    const jaNoBanco = new Set<string>();
    for (let de = 0; ; de += 1000) {
      const { data, error } = await sb.from('entregas').select('data').in('data', datas).order('id').range(de, de + 999);
      if (error) throw new Error(`Erro ao consultar datas existentes: ${error.message}`);
      for (const x of data ?? []) jaNoBanco.add(x.data as string);
      if ((data ?? []).length < 1000) break;
    }
    if (jaNoBanco.size) {
      linhasE = linhasE.filter((l) => !jaNoBanco.has(String(l.data)));
      avisos.push({
        aba: 'operações', linha: 0, tipo: 'informativo',
        mensagem: `Dias já existentes mantidos como estão (vale o dashboard Excel): ${[...jaNoBanco].sort().map((d) => d.split('-').reverse().join('/')).join(', ')}.`,
      });
    }
  }
  const linhasD = [...mD.values()];

  const datasE = [...new Set(linhasE.map((l) => String(l.data)))];
  const datasD = [...new Set(linhasD.map((l) => String(l.data)))];
  const camposE = Object.keys(linhaEntrega(r.entregas[0] ?? ({ transportadoras: {} } as Entrega)));
  const camposD = Object.keys(linhaDevolucao(r.devolucoes[0] ?? ({} as Devolucao)));
  const [bE, bD] = await Promise.all([
    linhasE.length ? existentes(sb, 'entregas', camposE, datasE) : new Map<string, Linha>(),
    linhasD.length ? existentes(sb, 'devolucoes', camposD, datasD) : new Map<string, Linha>(),
  ]);

  const alteracoes: Alteracao[] = [];
  const e = comparar('entregas', linhasE, bE, alteracoes);
  const d = comparar('devolucoes', linhasD, bD, alteracoes);
  const datas = [...datasE, ...datasD].sort();

  return {
    motivos: r.motivos,
    avisos,
    alteracoes,
    contagem: { entregas: e.c, devolucoes: d.c, rejeitadas: avisos.filter((a) => a.tipo === 'rejeitada').length },
    datas: { primeira: datas[0] ?? null, ultima: datas[datas.length - 1] ?? null },
    gravar: { entregas: e.gravar, devolucoes: d.gravar },
  };
}

async function emLotes(itens: Linha[], gravar: (lote: Linha[]) => PromiseLike<{ error: { message: string } | null }>, nome: string) {
  for (let i = 0; i < itens.length; i += LOTE) {
    const { error } = await gravar(itens.slice(i, i + LOTE));
    if (error) throw new Error(`Erro ao gravar ${nome}: ${error.message}`);
  }
}

/** Grava no banco só o que é novo ou diferente e registra a importação. */
export async function gravarImportacao(
  sb: SupabaseClient,
  args: {
    arquivo: Uint8Array;
    arquivoNome: string;
    usuarioId: string | null;
    origem: 'upload_xlsx' | 'google_sheets';
    podeAtualizarMotivos: boolean;
    /** false na sincronização automática: sem mudança, não registra nada. */
    registrarSemMudanca?: boolean;
    opcoes?: OpcoesPlano;
  },
): Promise<ResultadoGravacao> {
  const plano = await planejarImportacao(sb, args.arquivo, args.opcoes);
  const { entregas: ce, devolucoes: cd } = plano.contagem;
  if (!ce.lidas && !cd.lidas) {
    throw new Error('Nenhuma operação ou devolução encontrada. Confira se a planilha tem as abas BASE_DIARIA e BASE DEV-REENT.');
  }
  if (plano.motivos.length && !args.podeAtualizarMotivos) {
    plano.avisos.push({ aba: 'MOTIVOS RETORNOS', linha: 0, tipo: 'permissao', mensagem: 'Catálogo de motivos não atualizado: apenas administradores alteram cadastros.' });
  }
  const mudou = plano.gravar.entregas.length + plano.gravar.devolucoes.length > 0;
  if (!mudou && args.registrarSemMudanca === false) return { ...plano, importacaoId: null };

  const { data: imp, error: errImp } = await sb
    .from('importacoes')
    .insert({
      origem: args.origem,
      arquivo_nome: args.arquivoNome,
      usuario_id: args.usuarioId,
      linhas_lidas: ce.lidas + cd.lidas,
      linhas_novas: ce.novas + cd.novas,
      linhas_atualizadas: ce.alteradas + cd.alteradas,
      linhas_rejeitadas: plano.contagem.rejeitadas,
      avisos: plano.avisos,
      alteracoes: plano.alteracoes,
    })
    .select('id')
    .single();
  if (errImp || !imp) throw new Error(`Erro ao registrar a importação: ${errImp?.message}`);
  const id = imp.id as number;
  const carimbo = { importacao_id: id, atualizado_em: new Date().toISOString() };

  if (plano.motivos.length && args.podeAtualizarMotivos) {
    await emLotes(plano.motivos as unknown as Linha[], (l) => sb.from('motivos').upsert(l, { onConflict: 'descricao' }), 'motivos');
  }
  await emLotes(plano.gravar.entregas.map((l) => ({ ...l, ...carimbo })), (l) => sb.from('entregas').upsert(l, { onConflict: CHAVE.entregas.join(',') }), 'entregas');
  await emLotes(plano.gravar.devolucoes.map((l) => ({ ...l, ...carimbo })), (l) => sb.from('devolucoes').upsert(l, { onConflict: CHAVE.devolucoes.join(',') }), 'devoluções');

  return { ...plano, importacaoId: id };
}
