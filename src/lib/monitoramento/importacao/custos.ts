/**
 * Importação da planilha de custos da equipe (pedágio etc., item 78), na filosofia da porta única:
 * compara com o banco, grava SÓ o que mudou (antes/depois), registra em `importacoes`
 * (origem planilha_custos) e liga cada lançamento à operação do dia pelo nome da pessoa.
 *
 * Ligação com a operação (equipe do dia na planilha diária: motorista, ajudante, ajudante2):
 *  1. nome inteiro igual, numa operação só           -> "nome";
 *  2. senão, primeiro e último nome, ou um nome que é o começo do outro ("ISAQUE" = "ISAQUE ALVES VIEIRA"), numa operação só -> "nome_parcial";
 *  3. a pessoa (ou o primeiro nome) em mais de uma operação no dia -> "ambiguo" (sem rota);
 *  4. ninguém com esse nome na equipe do dia        -> "sem_equipe" (sem rota).
 * O custo total do dia está sempre certo; só a divisão por rota depende da ligação.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Aviso } from '@/lib/monitoramento/dados/tipos';
import type { LancamentoCusto } from '@/lib/monitoramento/google/planilha-custos';
import { chave as chaveTexto, pessoa as separarPessoa } from '@/lib/monitoramento/regras/normalizacao';

type Ligacao = 'nome' | 'nome_parcial' | 'ambiguo' | 'sem_equipe';
type Linha = LancamentoCusto & { id_carga: string | null; ligacao: Ligacao };
const CAMPOS = ['valor', 'utilizado', 'troco', 'id_carga', 'ligacao'] as const;
const chave = (l: Pick<Linha, 'data' | 'pessoa' | 'tipo' | 'seq'>) => `${l.data}|${l.pessoa}|${l.tipo}|${l.seq}`;

export interface ResultadoCustos {
  lidas: number;
  novas: number;
  alteradas: number;
  removidas: number;
  iguais: number;
  ligacao: Record<Ligacao, number>;
  avisos: Aviso[];
  importacaoId: number | null;
}

async function emLotes<T>(itens: T[], tamanho: number, fn: (lote: T[]) => Promise<void>) {
  for (let i = 0; i < itens.length; i += tamanho) await fn(itens.slice(i, i + tamanho));
}

/** Acha a operação do dia de uma pessoa (regras no topo do arquivo). */
export function ligarPessoa(nome: string, ops: { id_carga: string; equipe: string[] }[]): { id_carga: string | null; ligacao: Ligacao } {
  const alvo = chaveTexto(nome);
  const p = alvo.split(' ');
  const tentar = (f: (n: string) => boolean) => ops.filter((o) => o.equipe.some(f));
  // O nome mais curto é o começo do mais longo, palavra por palavra ("ISAQUE" e "ISAQUE ALVES" ->
  // "ISAQUE ALVES VIEIRA"), tolerando espaço perdido ("ISAQUE A LVES"). Primeiro nome igual com sobrenome
  // diferente NÃO liga ("MANOEL NETO" x "MANOEL PEREIRA" são pessoas diferentes).
  const comeco = (n: string) => {
    const [curto, longo] = n.length <= alvo.length ? [n, alvo] : [alvo, n];
    const c = curto.replace(/ /g, '');
    let acumulado = '';
    for (const w of longo.split(' ')) {
      acumulado += w;
      if (acumulado === c) return true;
      if (acumulado.length > c.length) return false;
    }
    return false;
  };
  const regras: ((n: string) => boolean)[] = [
    (n) => n === alvo,
    (n) => p.length > 1 && n.split(' ').length > 1 && n.split(' ')[0] === p[0] && n.split(' ').at(-1) === p.at(-1),
    comeco,
  ];
  for (const [i, f] of regras.entries()) {
    const c = tentar(f);
    if (c.length === 1) return { id_carga: c[0].id_carga, ligacao: i === 0 ? 'nome' : 'nome_parcial' };
    if (c.length > 1) return { id_carga: null, ligacao: 'ambiguo' };
  }
  return { id_carga: null, ligacao: 'sem_equipe' };
}

export async function importarCustos(
  sb: SupabaseClient,
  lidos: { lancamentos: LancamentoCusto[]; avisos: Aviso[]; lidos: string[] },
  args: { usuarioId: string; arquivoNome: string; previa?: boolean },
): Promise<ResultadoCustos> {
  const avisos = [...lidos.avisos];
  const dias = lidos.lidos;

  // Equipe de cada operação dos dias lidos.
  const opsPorDia = new Map<string, { id_carga: string; equipe: string[] }[]>();
  // ~35 operações por dia: 20 dias por consulta ficam abaixo do limite de 1.000 linhas do Supabase.
  await emLotes(dias, 20, async (lote) => {
    const { data, error } = await sb.from('entregas').select('data,id_carga,motorista,ajudante,ajudante2').in('data', lote);
    if (error) throw new Error(error.message);
    for (const o of data ?? []) {
      const equipe = [o.motorista, o.ajudante, o.ajudante2].filter(Boolean).map((x: string) => chaveTexto(separarPessoa(x).nome));
      opsPorDia.set(o.data, [...(opsPorDia.get(o.data) ?? []), { id_carga: o.id_carga, equipe }]);
    }
  });
  const ligacao: Record<Ligacao, number> = { nome: 0, nome_parcial: 0, ambiguo: 0, sem_equipe: 0 };
  const linhas: Linha[] = lidos.lancamentos.map((l) => {
    const ops = opsPorDia.get(l.data) ?? [];
    const r = ligarPessoa(l.pessoa, ops);
    ligacao[r.ligacao]++;
    return { ...l, ...r };
  });
  for (const d of dias) if (!opsPorDia.has(d)) avisos.push({ aba: d, linha: 0, tipo: 'informativo', mensagem: `${d}: dia ainda sem operações no banco; custos gravados sem rota (a ligação refaz na próxima leitura).` });

  // Diferença com o banco.
  const existentes = new Map<string, Linha>();
  await emLotes(dias, 30, async (lote) => {
    const { data, error } = await sb.from('custos_equipe').select('data,pessoa,tipo,seq,valor,utilizado,troco,id_carga,ligacao').in('data', lote);
    if (error) throw new Error(error.message);
    for (const x of data ?? [])
      existentes.set(chave(x), {
        ...x,
        valor: x.valor === null ? null : Number(x.valor),
        utilizado: x.utilizado === null ? null : Number(x.utilizado),
        troco: x.troco === null ? null : Number(x.troco),
      } as Linha);
  });
  const gravar: Linha[] = [];
  const alteracoes: { tabela: string; chave: string; campos: { campo: string; antes: unknown; depois: unknown }[] }[] = [];
  let novas = 0, iguais = 0;
  const vistas = new Set<string>();
  for (const l of linhas) {
    const k = chave(l);
    vistas.add(k);
    const atual = existentes.get(k);
    if (!atual) {
      novas++;
      gravar.push(l);
      continue;
    }
    const campos = CAMPOS.filter((c) => l[c] !== atual[c]).map((c) => ({ campo: c, antes: atual[c], depois: l[c] }));
    if (!campos.length) {
      iguais++;
      continue;
    }
    alteracoes.push({ tabela: 'custos_equipe', chave: `${l.data} | ${l.tipo} | lançamento ${l.seq}`, campos });
    gravar.push(l);
  }
  // Lançamento apagado da aba: sai do banco. Proteção: aba lida sem nenhum lançamento não remove nada.
  const diasComLinhas = new Set(linhas.map((l) => l.data));
  const remover = [...existentes.values()].filter((x) => diasComLinhas.has(x.data) && !vistas.has(chave(x)));
  for (const x of remover) alteracoes.push({ tabela: 'custos_equipe', chave: `${x.data} | ${x.tipo} | lançamento ${x.seq}`, campos: [{ campo: 'removido', antes: x.utilizado ?? x.valor, depois: 'saiu da planilha' }] });

  const resultado: ResultadoCustos = { lidas: linhas.length, novas, alteradas: alteracoes.length - remover.length, removidas: remover.length, iguais, ligacao, avisos, importacaoId: null };
  if (args.previa || (!gravar.length && !remover.length)) return resultado;

  const { data: imp, error: errImp } = await sb
    .from('importacoes')
    .insert({
      origem: 'planilha_custos',
      arquivo_nome: args.arquivoNome,
      usuario_id: args.usuarioId,
      linhas_lidas: linhas.length,
      linhas_novas: novas,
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
      .from('custos_equipe')
      .upsert(lote.map((l) => ({ ...l, importacao_id: imp.id, atualizado_em: agora })), { onConflict: 'data,pessoa,tipo,seq' });
    if (error) throw new Error(`Erro ao gravar custos: ${error.message}`);
  });
  for (const x of remover) {
    const { error } = await sb.from('custos_equipe').delete().eq('data', x.data).eq('pessoa', x.pessoa).eq('tipo', x.tipo).eq('seq', x.seq);
    if (error) throw new Error(`Erro ao remover custo: ${error.message}`);
  }
  return { ...resultado, importacaoId: imp.id };
}
