import 'server-only';
import { sessaoSig, type SessaoSig } from '@/lib/comum/sig2000';
import type { supabaseAdmin } from '@/lib/supabase/servidor';
import { DIA, fatoresSig, fmtSig } from './fontes';
import CARGA_SIG from './historico-sig-2026-12.json';

/**
 * Agente de crédito: aprendizado contínuo (0081, 18/12/2026). Roda todo dia pela Vercel (vercel.json):
 * 1. garante que a carga inicial (arquivo) está na tabela cli_credito_historico;
 * 2. importa os clientes novos do SIG (código depois do maior já importado), com a condição dada e a Receita;
 * 3. para clientes com 35 dias ou mais de cadastro, grava como estão pagando (de novo a cada 30 dias).
 * Cada passo tem teto por rodada para caber no tempo da função; o que sobrar fica para o dia seguinte.
 */

type Sb = ReturnType<typeof supabaseAdmin>;
const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const so = (v: unknown) => txt(v).replace(/\D/g, '');
const dataSig = (d: unknown) => {
  const m = txt(d).match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

export interface ResultadoAprendizado {
  cargaInicial: number;
  importados: number;
  ultimoCodigo: number;
  comportamentos: number;
  erros: string[];
}

async function receita(cnpj: string): Promise<Record<string, unknown> | null> {
  for (const url of [`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, `https://minhareceita.org/${cnpj}`]) {
    try {
      const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15_000), headers: { Accept: 'application/json' } });
      if (r.ok) return (await r.json()) as Record<string, unknown>;
      if (r.status === 404 || r.status === 400) return null;
    } catch {
      /* tenta a próxima */
    }
  }
  return null;
}

async function garantirCarga(sb: Sb): Promise<number> {
  const { count } = await sb.from('cli_credito_historico').select('sig_cod', { count: 'exact', head: true });
  if ((count ?? 0) >= CARGA_SIG.length) return 0;
  const linhas = CARGA_SIG.map((c) => ({
    sig_cod: c.sigCod,
    cnpj: c.cnpj,
    razao: c.razao,
    porte: c.porte,
    capital_social: c.capitalSocial,
    abertura: c.abertura,
    cnae: c.cnae,
    cnae_descricao: c.cnaeDescricao,
    mei: c.mei,
    filial: c.cnpj.slice(8, 12) !== '0001',
    cadastrado_em: c.cadastradoEm,
    limite: c.limite,
    modo_cobranca: c.modoCobranca,
    prazo: c.prazo,
  }));
  const { error } = await sb.from('cli_credito_historico').upsert(linhas, { onConflict: 'sig_cod', ignoreDuplicates: true });
  if (error) throw new Error(`Carga inicial: ${error.message}`);
  return linhas.length;
}

/** Importa clientes com código acima do maior já importado; para depois de 25 códigos vazios seguidos. */
async function importarNovos(sb: Sb, sig: SessaoSig, teto: number, erros: string[]): Promise<{ importados: number; ultimo: number }> {
  const { data } = await sb.from('cli_credito_historico').select('sig_cod').order('sig_cod', { ascending: false }).limit(1);
  let codigo = Number(data?.[0]?.sig_cod) || 0;
  if (!codigo) return { importados: 0, ultimo: 0 };
  let vazios = 0;
  let importados = 0;
  while (importados < teto && vazios < 25) {
    codigo++;
    const linhas = await sig.consultar('clientes_buscar', { clienteIni: String(codigo), clienteFim: String(codigo), qtde: '1' }).catch((e) => {
      erros.push(`SIG ${codigo}: ${e instanceof Error ? e.message : e}`);
      return null;
    });
    if (linhas === null) break;
    const l = linhas[0];
    if (!l) {
      vazios++;
      continue;
    }
    vazios = 0;
    const cnpj = so(l.CLI_CGCCPF);
    const cadastro = dataSig(l.DAT_CAD);
    // Só empresas (a memória compara CNPJ) e cadastro completo; o código fica marcado mesmo assim, para não voltar nele.
    const rf = cnpj.length === 14 && cadastro ? await receita(cnpj) : null;
    const abertura = txt(rf?.data_inicio_atividade).slice(0, 10) || null;
    const { error } = await sb.from('cli_credito_historico').upsert(
      {
        sig_cod: codigo,
        cnpj: cnpj.length === 14 ? cnpj : `ignorado-${codigo}`,
        razao: txt(rf?.razao_social ?? l.CLI_RAZ).slice(0, 120),
        natureza: txt(rf?.natureza_juridica),
        porte: txt(rf?.porte ?? rf?.descricao_porte).toUpperCase(),
        capital_social: Number(rf?.capital_social) || 0,
        abertura,
        cnae: txt(rf?.cnae_fiscal),
        cnae_descricao: txt(rf?.cnae_fiscal_descricao).slice(0, 120),
        uf: txt(rf?.uf ?? l.CLI_EST),
        ie_isento: txt(l.ISENTO) === 'S',
        mei: rf?.opcao_pelo_mei === true,
        filial: cnpj.length === 14 && cnpj.slice(8, 12) !== '0001',
        cadastrado_em: cadastro ?? new Date().toISOString().slice(0, 10),
        limite: Number(l.LIMITECRED) || 0,
        modo_cobranca: txt(l.MODO_COBRANCA),
        prazo: txt(l.PRAZO_PAGAMENTO),
        vendedor_sig: Number(l.VEN_COD) || null,
        grupo_sig: Number(l.GRUPO_CLI) || null,
        comprou: !!txt(l.DATA_PRIMEIRA_COMPRA),
        saldo_devedor: Number(l.SALDODEV) || 0,
        origem: cnpj.length === 14 && cadastro ? 'sig_diario' : 'sig_ignorado',
      },
      { onConflict: 'sig_cod' },
    );
    if (error) {
      erros.push(`Gravar ${codigo}: ${error.message}`);
      break;
    }
    importados++;
  }
  return { importados, ultimo: codigo };
}

/** Comportamento de pagamento dos clientes com 35+ dias de cadastro (revisto a cada 30 dias). */
async function atualizarComportamento(sb: Sb, sig: SessaoSig, teto: number, erros: string[]): Promise<number> {
  const corte = new Date(Date.now() - 35 * DIA).toISOString().slice(0, 10);
  const revisar = new Date(Date.now() - 30 * DIA).toISOString();
  const { data } = await sb
    .from('cli_credito_historico')
    .select('sig_cod')
    .neq('origem', 'sig_ignorado')
    .lte('cadastrado_em', corte)
    .or(`comportamento_em.is.null,comportamento_em.lt.${revisar}`)
    .order('comportamento_em', { ascending: true, nullsFirst: true })
    .limit(teto);
  const hoje = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate(), 12);
  let feitos = 0;
  for (const { sig_cod } of data ?? []) {
    try {
      const linhas: Record<string, unknown>[] = [];
      for (const liquidados of ['False', 'True'])
        linhas.push(
          ...(await sig.consultar('financeiro_documentos_a_receber', {
            clienteIni: String(sig_cod),
            clienteFim: String(sig_cod),
            dataInicio: fmtSig(hoje - 730 * DIA),
            dataFim: fmtSig(hoje + 730 * DIA),
            tipoData: 'vencto',
            liquidados,
            qtde: '2000',
            pagina: '1',
          })),
        );
      const { fatores: f } = fatoresSig(linhas, hoje);
      const { error } = await sb
        .from('cli_credito_historico')
        .update({
          titulos_vencidos_qtd: f['sig.titulos_vencidos_qtd'],
          valor_vencido: f['sig.titulos_vencidos_valor'],
          maior_atraso_dias: f['sig.maior_atraso_dias'],
          pago_em_dia_pct: f['sig.pago_em_dia_pct'],
          faturado_12m: f['sig.faturado_12m'],
          comportamento_em: new Date().toISOString(),
        })
        .eq('sig_cod', sig_cod);
      if (error) throw new Error(error.message);
      feitos++;
    } catch (e) {
      erros.push(`Pagamento ${sig_cod}: ${e instanceof Error ? e.message : e}`);
    }
  }
  return feitos;
}

export async function rodarAprendizado(sb: Sb, tetos = { novos: 80, comportamento: 40 }): Promise<ResultadoAprendizado> {
  const erros: string[] = [];
  const cargaInicial = await garantirCarga(sb);
  // Empresa 2 também cadastra clientes: a memória lê as duas empresas.
  const sig = await sessaoSig({ todasEmpresas: true });
  const { importados, ultimo } = await importarNovos(sb, sig, tetos.novos, erros);
  const comportamentos = await atualizarComportamento(sb, sig, tetos.comportamento, erros);
  return { cargaInicial, importados, ultimoCodigo: ultimo, comportamentos, erros };
}
