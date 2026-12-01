/**
 * Importação das ocorrências do SAC (pedido de 01/12/2026), na filosofia da porta única: compara com o banco,
 * grava SÓ o que mudou (antes/depois), registra em `importacoes` (origem planilha_ocorrencias) e liga cada
 * ocorrência ao romaneio do Fusion em que a NF saiu (tabela pedidos, mesma NF, data mais próxima até 10 dias;
 * empate: o romaneio de antes). A ligação é refeita a cada leitura: o Fusion pode gravar o romaneio depois.
 * Linha apagada da aba sai do banco (aba lida vazia não remove nada).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Aviso } from '@/lib/monitoramento/dados/tipos';
import { DIAS_LIGACAO_ROMANEIO, INICIO_OCORRENCIAS, type Ocorrencia } from '@/lib/monitoramento/dados/ocorrencias';

type Linha = {
  data: string; nf: string; n: number; cliente_codigo: string; cliente: string; motivo: string; produto: string; codigo_produto: string;
  quantidade: number | null; valor_total: number | null; setor: string; conclusao: string; causador: string; placa: string; status_sac: string;
  data_romaneio: string | null; id_carga: string | null;
};
const CAMPOS = ['cliente_codigo', 'cliente', 'motivo', 'produto', 'codigo_produto', 'quantidade', 'valor_total', 'setor', 'conclusao', 'causador', 'placa', 'status_sac', 'data_romaneio', 'id_carga'] as const;
const COLS = `data,nf,n,${CAMPOS.join(',')}`;
const chaveO = (l: { data: string; nf: string; n: number }) => `${l.data}|${l.nf}|${l.n}`;
const dias = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000);
const igual = (a: unknown, b: unknown) => (a === null || a === undefined || a === '' ? null : typeof a === 'number' || typeof b === 'number' ? Number(a) : a) === (b === null || b === undefined || b === '' ? null : typeof a === 'number' || typeof b === 'number' ? Number(b) : b);

export interface ResultadoOcorrencias {
  lidas: number;
  novas: number;
  alteradas: number;
  removidas: number;
  iguais: number;
  semRomaneio: number;
  avisos: Aviso[];
  importacaoId: number | null;
}

async function emLotes<T>(itens: T[], tamanho: number, fn: (lote: T[]) => Promise<void>) {
  for (let i = 0; i < itens.length; i += tamanho) await fn(itens.slice(i, i + tamanho));
}

export async function importarOcorrencias(
  sb: SupabaseClient,
  lido: { ocorrencias: Ocorrencia[]; avisos: Aviso[] },
  args: { usuarioId: string; arquivoNome: string; previa?: boolean },
): Promise<ResultadoOcorrencias> {
  const avisos = [...lido.avisos];
  // Romaneios do Fusion de cada NF.
  const nfs = [...new Set(lido.ocorrencias.map((o) => o.nf))];
  const romaneios = new Map<string, { data: string; id_carga: string }[]>();
  await emLotes(nfs, 200, async (lote) => {
    for (let de = 0; ; de += 1000) {
      const { data, error } = await sb.from('pedidos').select('nf,data,id_carga').in('nf', lote).order('data').order('id_carga').order('pedido').range(de, de + 999);
      if (error) throw new Error(error.message);
      for (const p of data ?? []) romaneios.set(p.nf, [...(romaneios.get(p.nf) ?? []), { data: p.data, id_carga: p.id_carga }]);
      if ((data ?? []).length < 1000) break;
    }
  });
  const ligar = (o: Ocorrencia) => {
    const ps = (romaneios.get(o.nf) ?? []).filter((p) => Math.abs(dias(o.data, p.data)) <= DIAS_LIGACAO_ROMANEIO);
    // Mais perto primeiro; empate: o romaneio anterior à ocorrência.
    ps.sort((a, b) => Math.abs(dias(o.data, a.data)) - Math.abs(dias(o.data, b.data)) || a.data.localeCompare(b.data));
    return ps[0] ?? null;
  };
  const linhas: Linha[] = lido.ocorrencias.map((o) => {
    const p = ligar(o);
    return {
      data: o.data, nf: o.nf, n: o.n, cliente_codigo: o.clienteCodigo, cliente: o.cliente, motivo: o.motivo, produto: o.produto, codigo_produto: o.codigoProduto,
      quantidade: o.quantidade, valor_total: o.valorTotal, setor: o.setor, conclusao: o.conclusao, causador: o.causador, placa: o.placa, status_sac: o.statusSac,
      data_romaneio: p?.data ?? null, id_carga: p?.id_carga ?? null,
    };
  });
  const semRomaneio = linhas.filter((l) => !l.id_carga).length;

  const existentes = new Map<string, Linha>();
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from('ocorrencias').select(COLS).gte('data', INICIO_OCORRENCIAS).order('data').order('nf').order('n').range(de, de + 999);
    if (error) throw new Error(error.message);
    for (const x of (data ?? []) as unknown as Linha[]) existentes.set(chaveO(x), x);
    if ((data ?? []).length < 1000) break;
  }
  const gravar: Linha[] = [];
  const alteracoes: { tabela: string; chave: string; campos: { campo: string; antes: unknown; depois: unknown }[] }[] = [];
  let novas = 0, iguais = 0;
  const vistas = new Set<string>();
  for (const l of linhas) {
    const k = chaveO(l);
    vistas.add(k);
    const atual = existentes.get(k);
    if (!atual) {
      novas++;
      gravar.push(l);
      continue;
    }
    const campos = CAMPOS.filter((c) => !igual(l[c], atual[c])).map((c) => ({ campo: c, antes: atual[c], depois: l[c] }));
    if (!campos.length) {
      iguais++;
      continue;
    }
    alteracoes.push({ tabela: 'ocorrencias', chave: `${l.data} | NF ${l.nf}${l.n > 1 ? ` (${l.n})` : ''}`, campos });
    gravar.push(l);
  }
  // Aba lida vazia (falha de leitura) não apaga nada.
  const remover = linhas.length ? [...existentes.values()].filter((x) => !vistas.has(chaveO(x))) : [];
  for (const x of remover) alteracoes.push({ tabela: 'ocorrencias', chave: `${x.data} | NF ${x.nf}${x.n > 1 ? ` (${x.n})` : ''}`, campos: [{ campo: 'removido', antes: x.motivo, depois: 'saiu da planilha' }] });

  const resultado: ResultadoOcorrencias = { lidas: linhas.length, novas, alteradas: alteracoes.length - remover.length, removidas: remover.length, iguais, semRomaneio, avisos, importacaoId: null };
  if (args.previa || (!gravar.length && !remover.length)) return resultado;

  const { data: imp, error: errImp } = await sb
    .from('importacoes')
    .insert({
      origem: 'planilha_ocorrencias',
      arquivo_nome: args.arquivoNome,
      usuario_id: args.usuarioId,
      linhas_lidas: linhas.length,
      linhas_novas: novas,
      linhas_atualizadas: alteracoes.length,
      linhas_rejeitadas: avisos.filter((a) => a.tipo === 'rejeitada').length,
      avisos,
      alteracoes: alteracoes.length > 2000 ? alteracoes.slice(0, 2000) : alteracoes,
    })
    .select('id')
    .single();
  if (errImp || !imp) throw new Error(`Erro ao registrar a importação: ${errImp?.message}`);
  const agora = new Date().toISOString();
  await emLotes(gravar, 500, async (lote) => {
    const { error } = await sb.from('ocorrencias').upsert(lote.map((l) => ({ ...l, importacao_id: imp.id, atualizado_em: agora })), { onConflict: 'data,nf,n' });
    if (error) throw new Error(`Erro ao gravar ocorrências: ${error.message}`);
  });
  for (const x of remover) {
    const { error } = await sb.from('ocorrencias').delete().eq('data', x.data).eq('nf', x.nf).eq('n', x.n);
    if (error) throw new Error(`Erro ao remover ocorrência: ${error.message}`);
  }
  return { ...resultado, importacaoId: imp.id };
}
