import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { semanaIso } from '@/lib/importacao/parser';
import { unificarRotas } from '@/lib/regras/rotas';
import type { Colaborador } from '@/lib/regras/vinculo';
import { eficiencia, retornos, semaforo } from '@/lib/regras/indicadores';
import type { Aviso, BaseDados, Devolucao, Entrega, MotivoCatalogo } from './tipos';

/** Busca todas as linhas, contornando o limite de 1000 por consulta da API. */
async function tudo<T>(sb: SupabaseClient, tabela: string, colunas: string): Promise<T[]> {
  const saida: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from(tabela).select(colunas).order('data').order('id').range(de, de + 999);
    if (error) throw new Error(`Erro ao ler ${tabela}: ${error.message}`);
    saida.push(...(data as T[]));
    if (data.length < 1000) return saida;
  }
}

type LinhaE = {
  data: string; id_carga: string; veiculo: string; motorista: string | null; motorista_transportadora: string | null;
  ajudante: string | null; ajudante_transportadora: string | null; ajudante2: string | null; ajudante2_transportadora: string | null;
  rota: string; pedidos: number; realizadas: number; cancelamento: number; reentrega: number; pendentes: number;
  recebido_por: string | null; status: string;
};
type LinhaD = {
  data: string; nf: string; valor_nf: number | null; cliente: string | null; rota: string | null; ajudantes: string | null;
  motorista: string | null; veiculo: string | null; conferente: string | null; motivo: string | null; setor: string | null;
  rca: string | null; observacao: string | null; tratativa: 'CANCELAR' | 'REENTREGA' | null;
};

export async function carregarBase(sb: SupabaseClient): Promise<BaseDados> {
  const [le, ld, imp, mot, col] = await Promise.all([
    tudo<LinhaE>(sb, 'entregas', 'id,data,id_carga,veiculo,motorista,motorista_transportadora,ajudante,ajudante_transportadora,ajudante2,ajudante2_transportadora,rota,pedidos,realizadas,cancelamento,reentrega,pendentes,recebido_por,status'),
    tudo<LinhaD>(sb, 'devolucoes', 'id,data,nf,valor_nf,cliente,rota,ajudantes,motorista,veiculo,conferente,motivo,setor,rca,observacao,tratativa'),
    sb.from('importacoes').select('arquivo_nome, origem, criado_em, avisos').order('criado_em', { ascending: false }).limit(1).maybeSingle(),
    sb.from('motivos').select('codigo, descricao, setor').order('codigo'),
    sb.from('colaboradores').select('nome, funcao, vinculo').eq('ativo', true),
  ]);

  const entregas: Entrega[] = le.map((r) => {
    const ef = eficiencia(r.realizadas, r.pedidos);
    return {
      data: r.data, semana: semanaIso(r.data), mes: r.data.slice(0, 7), idCarga: r.id_carga, veiculo: r.veiculo,
      motorista: r.motorista ?? '', ajudante: r.ajudante ?? '', ajudante2: r.ajudante2 ?? '',
      transportadoras: { motorista: r.motorista_transportadora, ajudante: r.ajudante_transportadora, ajudante2: r.ajudante2_transportadora },
      rota: r.rota, pedidos: r.pedidos, realizadas: r.realizadas, cancelamento: r.cancelamento, reentrega: r.reentrega,
      pendentes: r.pendentes, retornos: retornos(r), eficiencia: ef, semaforo: semaforo(ef),
      recebidoPor: r.recebido_por ?? '', status: r.status,
    };
  });
  const devolucoes: Devolucao[] = ld.map((r) => ({
    data: r.data, semana: semanaIso(r.data), mes: r.data.slice(0, 7), nf: r.nf, valor: Number(r.valor_nf ?? 0),
    cliente: r.cliente ?? '', rota: r.rota ?? '', ajudantes: r.ajudantes ?? '', motorista: r.motorista ?? '',
    veiculo: r.veiculo ?? '', conferente: r.conferente ?? '', motivo: r.motivo ?? '', setor: r.setor ?? '',
    rca: r.rca ?? '', observacao: r.observacao ?? '', tratativa: r.tratativa,
  }));

  // Mesma rota escrita de formas diferentes (JD x JARDIM, com/sem parênteses) vira uma só.
  unificarRotas(entregas, devolucoes);

  const u = imp.data;
  return {
    ultimaImportacao: u ? { arquivo: u.arquivo_nome ?? '', em: u.criado_em, origem: u.origem } : null,
    entregas,
    devolucoes,
    motivos: (mot.data ?? []) as MotivoCatalogo[],
    colaboradores: (col.data ?? []) as Colaborador[],
    avisos: (u?.avisos as Aviso[] | undefined) ?? [],
  };
}
