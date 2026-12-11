import type { SupabaseClient } from '@supabase/supabase-js';
import { emLotes, sessaoSig, type LinhaSig, type SessaoSig } from '@/lib/comum/sig2000';
import { dataSig, hojeSP, somarDiasIso } from '@/lib/compras/coleta';

/**
 * Coleta do Vendas (11/12/2026): lê o SIG2000 (empresa 1) e grava nas tabelas vd_ (migração 0057).
 * Substitui o "build" do Painel de Vendas e a cópia manual dos dados para a Parcial: as duas telas leem o mesmo
 * faturado do banco. Roda no robô (scripts/vendas/coletar-sig.ts, GitHub Actions). Partes:
 *   faturado    gerencial de vendas, um dia por vez, somado por nota × vendedora × cliente × categoria (Papel/Padrão)
 *               → vd_faturado; regrava o histórico mensal (vd_cliente_mes) dos meses lidos
 *   clientes    cadastro de clientes (carteira) → vd_clientes
 *   calendario  cria os dias úteis do mês atual e do seguinte (seg a sex, menos feriados do SIG) sem mexer nos
 *               dias que alguém marcou na tela Parâmetros
 * Depois compacta: detalhe de nota só dos 2 meses anteriores ao atual; o histórico mensal fica.
 */

const num = (v: unknown) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const txt = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());
const paraSig = (iso: string) => iso.split('-').reverse().join('-');

async function todas(sig: SessaoSig, rota: string, args: Record<string, string>, porPagina: number, maxPaginas = 300) {
  const saida: LinhaSig[] = [];
  for (let pagina = 1; pagina <= maxPaginas; pagina++) {
    const r = await sig.pagina(rota, { ...args, qtde: String(porPagina), pagina: String(pagina) });
    saida.push(...r.linhas);
    if (r.brutas < porPagina) break;
  }
  return saida;
}

async function gravar(sb: SupabaseClient, tabela: string, linhas: Record<string, unknown>[], onConflict?: string) {
  for (let i = 0; i < linhas.length; i += 1000) {
    const lote = linhas.slice(i, i + 1000);
    const { error } = onConflict ? await sb.from(tabela).upsert(lote, { onConflict }) : await sb.from(tabela).insert(lote);
    if (error) throw new Error(`${tabela}: ${error.message}`);
  }
}

/** Todos os registros de uma tabela (o PostgREST devolve no máximo 1000 por vez). */
async function lerTudo<T>(sb: SupabaseClient, tabela: string, colunas: string): Promise<T[]> {
  const saida: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from(tabela).select(colunas).range(i, i + 999);
    if (error) throw new Error(`${tabela}: ${error.message}`);
    saida.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return saida;
  }
}

export interface OpcoesColetaVendas {
  hoje?: string;
  /** Faturado: período a reler (padrão: do dia 1 do mês até hoje; nos 5 primeiros dias do mês, também o mês anterior). */
  de?: string;
  ate?: string;
  so?: ('faturado' | 'clientes' | 'calendario')[];
  /** Não compacta (carga do histórico, que roda mês a mês e compacta no fim). */
  semCompactar?: boolean;
  origem?: string;
  log?: (m: string) => void;
}

export interface ResumoColetaVendas {
  faturado?: { de: string; ate: string; linhas: number; itens: number; meses: string[] };
  clientes?: number;
  calendario?: number;
  compactadas?: number;
  segundos?: number;
}

/** Período padrão do faturado: o mês corrente até hoje (e o anterior inteiro nos primeiros dias, para notas atrasadas). */
export function periodoPadrao(hoje: string) {
  const ini = `${hoje.slice(0, 7)}-01`;
  return { de: Number(hoje.slice(8, 10)) <= 5 ? `${somarDiasIso(ini, -1).slice(0, 7)}-01` : ini, ate: hoje };
}

export async function coletarVendas(sb: SupabaseClient, o: OpcoesColetaVendas = {}): Promise<ResumoColetaVendas> {
  const t0 = Date.now();
  const hoje = o.hoje ?? hojeSP();
  const faz = (p: NonNullable<OpcoesColetaVendas['so']>[number]) => !o.so || o.so.includes(p);
  const log = o.log ?? (() => {});
  const resumo: ResumoColetaVendas = {};
  if (!process.env.SIG2000_MCP_URL) throw new Error('SIG2000_MCP_URL não configurado (no GitHub: Settings → Secrets and variables → Actions).');
  const { data: reg, error: erroReg } = await sb.from('vd_coletas').insert({ origem: o.origem ?? '' }).select('id').single();
  if (erroReg) throw new Error(`Não consegui gravar no banco (vd_coletas): ${erroReg.message}. Confira se a migração 0057 está aplicada.`);
  const idColeta = reg?.id as number | undefined;
  try {
    const sig = await sessaoSig();

    if (faz('faturado')) {
      const padrao = periodoPadrao(hoje);
      const de = o.de ?? padrao.de;
      const ate = o.ate ?? padrao.ate;
      const { data: chamex, error: eCh } = await sb.from('vd_chamex').select('codigo');
      if (eCh) throw new Error(`vd_chamex: ${eCh.message}`);
      const papel = new Set((chamex ?? []).map((c) => String(c.codigo).trim()));
      if (!papel.size) log('aviso: lista Chamex vazia (tela Parâmetros); todo o faturado vai para Padrão');

      const dias: string[] = [];
      for (let d = de; d <= ate; d = somarDiasIso(d, 1)) dias.push(d);
      // Um dia por consulta (página de 400 itens, máximo da rota); 3 dias ao mesmo tempo.
      const porDia = await emLotes(dias, 3, async (d) => {
        const linhas = await todas(sig, 'gerencial_vendas', { dataInicio: paraSig(d), dataFim: paraSig(d), tipoData: 'emissao' }, 400);
        log(`${d}: ${linhas.length} itens`);
        return linhas;
      });
      const itens = porDia.flat();
      const soma = new Map<string, Record<string, unknown>>();
      const vendedores = new Map<number, string>();
      for (const l of itens) {
        const data = dataSig(l.NFS_EMISSAO);
        const vendedora = txt(l.VEN_NOME);
        const cli = num(l.CLI_COD);
        if (!data || !vendedora || cli === null) continue;
        const venCod = num(l.VEN_COD1);
        if (venCod) vendedores.set(venCod, vendedora);
        const categoria = papel.has(String(l.PRO_OUTRO ?? '').trim()) ? 'P' : 'S';
        const nota = txt(l.NFS_DOC) ?? '';
        const k = `${data}|${nota}|${vendedora}|${cli}|${categoria}`;
        const a = soma.get(k);
        if (a) {
          a.venda = Number(a.venda) + (num(l.SUM_VENDA) ?? 0);
          a.custo = Number(a.custo) + (num(l.SUM_CUSTO) ?? 0);
          a.itens = Number(a.itens) + 1;
        } else
          soma.set(k, {
            data,
            nota,
            vendedora,
            ven_cod: venCod,
            supervisor_sig: txt(l.SUP_NOME),
            cli_cod: cli,
            cliente: txt(l.CLI_RAZ),
            categoria,
            venda: num(l.SUM_VENDA) ?? 0,
            custo: num(l.SUM_CUSTO) ?? 0,
            itens: 1,
          });
      }
      // Relê o período inteiro: nota cancelada no SIG sai daqui também.
      const { error } = await sb.from('vd_faturado').delete().gte('data', de).lte('data', ate);
      if (error) throw new Error(`vd_faturado: ${error.message}`);
      const linhas = [...soma.values()].map((x) => ({ ...x, venda: Math.round(Number(x.venda) * 100) / 100, custo: Math.round(Number(x.custo) * 100) / 100 }));
      await gravar(sb, 'vd_faturado', linhas);
      if (vendedores.size) await gravar(sb, 'vd_vendedores', [...vendedores].map(([ven_cod, nome]) => ({ ven_cod, nome, atualizado_em: new Date().toISOString() })), 'ven_cod');
      const meses = [...new Set(dias.map((d) => d.slice(0, 7)))];
      for (const mes of meses) {
        const { error: e2 } = await sb.rpc('vd_recalcular_cliente_mes', { p_mes: mes });
        if (e2) throw new Error(`vd_recalcular_cliente_mes: ${e2.message}`);
      }
      resumo.faturado = { de, ate, linhas: linhas.length, itens: itens.length, meses };
      log(`faturado de ${de} a ${ate}: ${itens.length} itens em ${linhas.length} linhas`);
    }

    if (faz('clientes')) {
      const cad = await todas(sig, 'clientes_buscar', {}, 1000);
      const nomes = new Map((await lerTudo<{ ven_cod: number; nome: string }>(sb, 'vd_vendedores', 'ven_cod, nome')).map((v) => [v.ven_cod, v.nome]));
      const linhas = cad
        .filter((c) => num(c.CLI_COD) !== null)
        .map((c) => ({
          cli_cod: num(c.CLI_COD),
          razao: txt(c.CLI_RAZ),
          ven_cod: num(c.VEN_COD),
          vendedora: nomes.get(num(c.VEN_COD) ?? -1) ?? null,
          status: num(c.CLI_STATUS),
          atualizado_em: new Date().toISOString(),
        }));
      await gravar(sb, 'vd_clientes', linhas, 'cli_cod');
      resumo.clientes = linhas.length;
      log(`${linhas.length} clientes no cadastro`);
    }

    if (faz('calendario')) {
      const feriados = new Set((await sig.consultar('feriados')).map((f) => dataSig(f.FERIADO)).filter(Boolean) as string[]);
      const ini = `${hoje.slice(0, 7)}-01`;
      const fim = somarDiasIso(`${somarDiasIso(ini, 62).slice(0, 7)}-01`, -1); // fim do mês seguinte
      const { data: existentes, error } = await sb.from('vd_calendario').select('data').gte('data', ini).lte('data', fim);
      if (error) throw new Error(`vd_calendario: ${error.message}`);
      const ja = new Set((existentes ?? []).map((x) => x.data as string));
      const novos: { data: string; util: boolean }[] = [];
      for (let d = ini; d <= fim; d = somarDiasIso(d, 1)) {
        if (ja.has(d)) continue;
        const sem = new Date(`${d}T12:00:00Z`).getUTCDay();
        novos.push({ data: d, util: sem !== 0 && sem !== 6 && !feriados.has(d) });
      }
      if (novos.length) await gravar(sb, 'vd_calendario', novos);
      resumo.calendario = novos.length;
    }

    if (!o.so && !o.semCompactar) {
      const { data, error } = await sb.rpc('vd_compactar', { p_hoje: hoje });
      if (error) throw new Error(`vd_compactar: ${error.message}`);
      resumo.compactadas = data as number;
    }

    resumo.segundos = Math.round((Date.now() - t0) / 1000);
    if (idColeta) await sb.from('vd_coletas').update({ fim: new Date().toISOString(), ok: true, resumo }).eq('id', idColeta);
    return resumo;
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    if (idColeta) await sb.from('vd_coletas').update({ fim: new Date().toISOString(), ok: false, resumo, erro }).eq('id', idColeta);
    throw e;
  }
}
