import type { SupabaseClient } from '@supabase/supabase-js';
import { ALMOXARIFADO_SIG, emLotes, sessaoSig, type LinhaSig, type SessaoSig } from '@/lib/comum/sig2000';

/**
 * Coleta diária do Compras (04/12/2026): lê do SIG2000 (empresa 1, AMC) e grava nas tabelas cp_ (migração 0038).
 * Roda no robô (scripts/compras/coletar-sig.ts, GitHub Actions), não numa tela. Ordem:
 *   grupos → cadastro (por grupo) → estoque do dia → fornecedores → pendentes → vendas por dia → feriados
 *   → recontagem de semana/mês → compactação (detalhe com mais de 60 dias).
 * Tempo típico: cerca de 1 minuto (a maior parte é o cadastro, 1 consulta por grupo).
 */

const num = (v: unknown) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const txt = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());
/** "DD-MM-AAAA" do SIG → "AAAA-MM-DD". */
export const dataSig = (v: unknown) => {
  const m = String(v ?? '').match(/^(\d{2})-(\d{2})-(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
/** "AAAA-MM-DD" → "DD-MM-AAAA" (filtros do SIG). */
const paraSig = (iso: string) => iso.split('-').reverse().join('-');
const chaveProduto = (l: LinhaSig) => `${num(l.GRUPO_COD)}-${num(l.SUBGRUPO_COD)}-${num(l.PRO_COD)}`;

export const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
export const somarDiasIso = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Todas as páginas de uma rota do SIG. */
async function todas(sig: SessaoSig, rota: string, args: Record<string, string>, porPagina: number) {
  const saida: LinhaSig[] = [];
  for (let pagina = 1; pagina <= 200; pagina++) {
    const r = await sig.pagina(rota, { ...args, qtde: String(porPagina), pagina: String(pagina) });
    saida.push(...r.linhas);
    // Para pelo total antes do filtro da empresa 1: página cheia = pode haver mais.
    if (r.brutas < porPagina) break;
  }
  return saida;
}

/** Grava em lotes (o PostgREST aceita bem até alguns milhares de linhas por chamada). */
async function gravar(sb: SupabaseClient, tabela: string, linhas: Record<string, unknown>[], onConflict?: string) {
  for (let i = 0; i < linhas.length; i += 1000) {
    const lote = linhas.slice(i, i + 1000);
    const { error } = onConflict ? await sb.from(tabela).upsert(lote, { onConflict }) : await sb.from(tabela).insert(lote);
    if (error) throw new Error(`${tabela}: ${error.message}`);
  }
}

export interface OpcoesColeta {
  /** Dia do retrato de estoque (padrão: hoje em São Paulo). */
  hoje?: string;
  /** Vendas: período a reler (padrão: os últimos 7 dias, para pegar notas lançadas com atraso). */
  vendasDe?: string;
  vendasAte?: string;
  /** Pula partes (ex.: na carga inicial de vendas, só as vendas). */
  so?: ('cadastro' | 'estoque' | 'fornecedores' | 'pendentes' | 'vendas' | 'feriados')[];
  origem?: string;
  /** Mensagens de andamento (o script imprime). */
  log?: (m: string) => void;
}

export interface ResumoColeta {
  grupos?: number;
  produtos?: number;
  estoque?: number;
  fornecedores?: number;
  pendentes?: number;
  vendas?: { de: string; ate: string; linhas: number };
  feriados?: number;
  compactacao?: unknown;
  segundos?: number;
}

export async function coletarCompras(sb: SupabaseClient, o: OpcoesColeta = {}): Promise<ResumoColeta> {
  const t0 = Date.now();
  const hoje = o.hoje ?? hojeSP();
  const faz = (p: NonNullable<OpcoesColeta['so']>[number]) => !o.so || o.so.includes(p);
  const log = o.log ?? (() => {});
  const resumo: ResumoColeta = {};
  if (!process.env.SIG2000_MCP_URL) throw new Error('SIG2000_MCP_URL não configurado (no GitHub: Settings → Secrets and variables → Actions).');
  const { data: reg, error: erroReg } = await sb.from('cp_coletas').insert({ origem: o.origem ?? '' }).select('id').single();
  // Sem o registro, nada mais grava: para já, com a causa (ex.: migração 0038 não aplicada, segredo do banco errado).
  if (erroReg) throw new Error(`Não consegui gravar no banco (cp_coletas): ${erroReg.message}. Confira se a migração 0038 está aplicada e os segredos SUPABASE_URL / SUPABASE_SECRET_KEY.`);
  const idColeta = reg?.id as number | undefined;
  try {
    const sig = await sessaoSig();
    // Produto (grupo-subgrupo-produto) → código reduzido. O estoque e os pendentes não trazem o reduzido.
    const reduzido = new Map<string, string>();

    if (faz('cadastro') || faz('estoque') || faz('pendentes')) {
      const grupos = (await sig.consultar('produtos_grupos')).filter((g) => num(g.GRUPO_COD) !== null);
      if (faz('cadastro')) await gravar(sb, 'cp_grupos', grupos.map((g) => ({ codigo: num(g.GRUPO_COD), descricao: txt(g.GRUPO_DESC) ?? '' })), 'codigo');
      resumo.grupos = grupos.length;
      log(`${grupos.length} grupos`);

      const porGrupo = await emLotes(grupos, 6, (g) => todas(sig, 'produtos_consultar', { grupoCod: String(g.GRUPO_COD) }, 1000));
      const cadastro = porGrupo.flat().filter((p) => txt(p.PRO_REDUZI));
      for (const p of cadastro) reduzido.set(chaveProduto(p), txt(p.PRO_REDUZI)!);
      log(`${cadastro.length} produtos no cadastro`);

      // Estoque do dia (AMC): saldo físico e a custo; traz também o fornecedor e a unidade do produto.
      const estoque = faz('estoque') || faz('cadastro') ? await todas(sig, 'produtos_estoques', { almoxarifado: ALMOXARIFADO_SIG }, 1000) : [];
      const doEstoque = new Map(estoque.map((e) => [chaveProduto(e), e]));

      if (faz('cadastro')) {
        await gravar(
          sb,
          'cp_produtos',
          cadastro.map((p) => {
            const e = doEstoque.get(chaveProduto(p));
            return {
              codigo: txt(p.PRO_REDUZI),
              grupo: num(p.GRUPO_COD),
              subgrupo: num(p.SUBGRUPO_COD),
              produto: num(p.PRO_COD),
              descricao: txt(p.PRO_DESC) ?? '',
              status: txt(p.PRO_STATUS),
              tipo: txt(p.TIPO_COD),
              fornecedor_cod: num(e?.FOR_COD) || num(p.FOR_COD) || null,
              unidade: txt(e?.UNIDVENDA),
              custo_unitario: num(p.CUSTO_UNITARIO),
              medio_unitario: num(p.MEDIO_UNITARIO),
              custo_aquisicao: num(p.ULT_AQU_UNITARIO),
              preco_unitario: num(p.PRECO_UNITARIO),
              cadastrado_em: dataSig(p.DAT_CAD),
              ultima_entrada: dataSig(p.ULT_DAT),
              ultima_entrada_qtd: num(p.ULT_QTD),
              atualizado_em: new Date().toISOString(),
            };
          }),
          'codigo',
        );
        resumo.produtos = cadastro.length;
      }

      if (faz('estoque')) {
        const linhas = estoque
          .map((e) => ({ e, codigo: reduzido.get(chaveProduto(e)) }))
          .filter((x) => x.codigo)
          .map(({ e, codigo }) => ({ data: hoje, codigo, estoque: num(e.SALDO_FISICO) ?? 0, custo_total: num(e.SALDO_CUSTO), medio_total: num(e.SALDO_MEDIO) }));
        // Mesmo dia coletado de novo: o retrato é substituído (vale o último do dia).
        const { error } = await sb.from('cp_estoque').delete().eq('data', hoje);
        if (error) throw new Error(`cp_estoque: ${error.message}`);
        await gravar(sb, 'cp_estoque', linhas);
        resumo.estoque = linhas.length;
        log(`${linhas.length} itens no estoque de ${hoje} (${estoque.length - linhas.length} sem cadastro, ignorados)`);
      }
    }

    if (faz('fornecedores')) {
      const forn = (await sig.consultar('compras_fornecedores')).filter((f) => num(f.FOR_COD) !== null);
      await gravar(
        sb,
        'cp_fornecedores',
        forn.map((f) => ({ codigo: num(f.FOR_COD), razao: txt(f.FOR_RAZ) ?? '', fantasia: txt(f.FOR_FAN) ?? '', cnpj: txt(f.FOR_CGCCPF), atualizado_em: new Date().toISOString() })),
        'codigo',
      );
      resumo.fornecedores = forn.length;
      log(`${forn.length} fornecedores`);
    }

    if (faz('pendentes')) {
      // Histórico de pedidos por item (últimos 180 dias, limite da rota): fica o que tem saldo em aberto.
      const pedidos = await todas(sig, 'compras_pedidos_de_compras_historico', {}, 2000);
      const abertos = new Map<string, Record<string, unknown>>();
      for (const p of pedidos) {
        const saldo = num(p.PED_SALDO) ?? 0;
        if (saldo <= 0 || (txt(p.AL_COD) && txt(p.AL_COD) !== ALMOXARIFADO_SIG)) continue;
        const k = `${num(p.PED_NUM)}-${chaveProduto(p)}`;
        // O mesmo produto em duas linhas do pedido: soma.
        const ja = abertos.get(k);
        if (ja) {
          ja.saldo = Number(ja.saldo) + saldo;
          ja.pedida = Number(ja.pedida ?? 0) + (num(p.PED_QTD) ?? 0);
          continue;
        }
        abertos.set(k, {
          pedido: num(p.PED_NUM),
          grupo: num(p.GRUPO_COD),
          subgrupo: num(p.SUBGRUPO_COD),
          produto: num(p.PRO_COD),
          codigo: reduzido.get(chaveProduto(p)) ?? null,
          fornecedor_cod: num(p.FOR_COD),
          emissao: dataSig(p.PED_DATNES),
          previsao: dataSig(p.PED_PRVENT),
          unidade: txt(p.PED_UNI),
          fator: num(p.QECOMPRA),
          pedida: num(p.PED_QTD),
          saldo,
        });
      }
      // Retrato atual: troca tudo.
      const { error } = await sb.from('cp_pendentes').delete().gte('pedido', 0);
      if (error) throw new Error(`cp_pendentes: ${error.message}`);
      await gravar(sb, 'cp_pendentes', [...abertos.values()]);
      resumo.pendentes = abertos.size;
      log(`${abertos.size} itens de pedido em aberto`);
    }

    if (faz('vendas')) {
      const de = o.vendasDe ?? somarDiasIso(hoje, -6);
      const ate = o.vendasAte ?? hoje;
      // Um dia por consulta (~2,5 s cada; um período longo numa consulta só é bem mais lento por página).
      const dias: string[] = [];
      for (let d = de; d <= ate; d = somarDiasIso(d, 1)) dias.push(d);
      const vendas = (await emLotes(dias, 3, (d) => todas(sig, 'vendas_produtos', { dataInicio: paraSig(d), dataFim: paraSig(d), periodo: 'dia' }, 1000))).flat();
      // A rota já devolve só a empresa 1 (conferido em 04/12/2026: soma igual à do gerencial, que traz a empresa).
      const porDia = new Map<string, Record<string, unknown>>();
      for (const v of vendas) {
        const data = dataSig(v.DATAEMISSAO);
        const codigo = txt(v.PRO_OUTRO);
        if (!data || !codigo) continue;
        const k = `${data}|${codigo}`;
        const a = porDia.get(k);
        if (a) {
          a.quantidade = Number(a.quantidade) + (num(v.SUM_QTD) ?? 0);
          a.valor = Number(a.valor) + (num(v.SUM_VENDA) ?? 0);
          a.custo = Number(a.custo) + (num(v.SUM_CUSTO) ?? 0);
          a.documentos = Number(a.documentos) + (num(v.DOCUMENTOS) ?? 0);
        } else porDia.set(k, { data, codigo, quantidade: num(v.SUM_QTD) ?? 0, valor: num(v.SUM_VENDA) ?? 0, custo: num(v.SUM_CUSTO) ?? 0, documentos: num(v.DOCUMENTOS) ?? 0 });
      }
      // Relê o período inteiro: o que sumiu do SIG (nota cancelada) sai daqui também.
      const { error } = await sb.from('cp_vendas_dia').delete().gte('data', de).lte('data', ate);
      if (error) throw new Error(`cp_vendas_dia: ${error.message}`);
      await gravar(sb, 'cp_vendas_dia', [...porDia.values()]);
      const { error: e2 } = await sb.rpc('cp_recalcular_vendas', { de, ate });
      if (e2) throw new Error(`cp_recalcular_vendas: ${e2.message}`);
      resumo.vendas = { de, ate, linhas: porDia.size };
      log(`vendas de ${de} a ${ate}: ${porDia.size} linhas produto/dia`);
    }

    if (faz('feriados')) {
      const feriados = [...new Set((await sig.consultar('feriados')).map((f) => dataSig(f.FERIADO)).filter(Boolean))];
      await gravar(sb, 'cp_feriados', feriados.map((data) => ({ data })), 'data');
      resumo.feriados = feriados.length;
    }

    if (!o.so) {
      const { data, error } = await sb.rpc('cp_compactar', { hoje });
      if (error) throw new Error(`cp_compactar: ${error.message}`);
      resumo.compactacao = data;
    }

    resumo.segundos = Math.round((Date.now() - t0) / 1000);
    if (idColeta) await sb.from('cp_coletas').update({ fim: new Date().toISOString(), ok: true, resumo }).eq('id', idColeta);
    return resumo;
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    if (idColeta) await sb.from('cp_coletas').update({ fim: new Date().toISOString(), ok: false, resumo, erro }).eq('id', idColeta);
    throw e;
  }
}
