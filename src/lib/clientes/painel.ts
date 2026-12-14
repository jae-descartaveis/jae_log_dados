import { ABERTAS, emAberto, parada, type Etapa, type Solicitacao } from './tipos';

/**
 * Indicadores do Painel (ESPECIFICACAO, item 7). Calculados a partir das solicitações que o usuário vê
 * (cadastro e consulta veem todas). Funções puras: recebem `agora` para dar o mesmo número no teste e na tela.
 */

const DIA = 86_400_000;

export interface Indicadores {
  emAberto: number;
  paradas: number;
  aguardandoVendedor: number;
  aLancarSig: number;
  decididas30: number;
  /** null quando não houve decisão em 30 dias. */
  taxaAprovacao30: number | null;
  /** Dias, com casas decimais. null sem decisão. */
  tempoMedioDecisao: number | null;
  limiteAprovado30: number;
}

export interface LinhaResponsavel {
  responsavel: string;
  recebidas: number;
  emAnalise: number;
  aguardando: number;
  paradas: number;
}

export interface LinhaVendedor {
  vendedor: string;
  total: number;
  emAberto: number;
  aprovadas: number;
  recusadas: number;
  limiteAprovado: number;
}

const aprovada = (e: Etapa) => e === 'aprovada' || e === 'cadastrada_sig';

export function indicadores(lista: Solicitacao[], diasAlerta: number, agora = Date.now()): Indicadores {
  const abertas = lista.filter((s) => emAberto(s.etapa));
  const mes = lista.filter((s) => s.decididaEm && agora - new Date(s.decididaEm).getTime() <= 30 * DIA);
  const aprov = mes.filter((s) => aprovada(s.etapa));
  return {
    emAberto: abertas.length,
    paradas: abertas.filter((s) => parada(s, diasAlerta, agora)).length,
    aguardandoVendedor: lista.filter((s) => s.etapa === 'aguardando_documentos').length,
    aLancarSig: lista.filter((s) => s.etapa === 'aprovada').length,
    decididas30: mes.length,
    taxaAprovacao30: mes.length ? aprov.length / mes.length : null,
    tempoMedioDecisao: mes.length
      ? mes.reduce((t, s) => t + (new Date(s.decididaEm!).getTime() - new Date(s.criadaEm).getTime()), 0) / mes.length / DIA
      : null,
    limiteAprovado30: aprov.reduce((t, s) => t + (s.limiteAprovado ?? 0), 0),
  };
}

function agrupar<T>(itens: Solicitacao[], chave: (s: Solicitacao) => string, linha: (k: string, g: Solicitacao[]) => T): T[] {
  const g = new Map<string, Solicitacao[]>();
  for (const s of itens) {
    const k = chave(s) || '-';
    g.set(k, [...(g.get(k) ?? []), s]);
  }
  return [...g.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'pt-BR')).map(([k, v]) => linha(k, v));
}

/** Em aberto, por responsável no cadastro. */
export function filaPorResponsavel(lista: Solicitacao[], diasAlerta: number, agora = Date.now()): LinhaResponsavel[] {
  return agrupar(
    lista.filter((s) => ABERTAS.includes(s.etapa)),
    (s) => s.responsavel || 'Sem responsável',
    (k, g) => ({
      responsavel: k,
      recebidas: g.filter((s) => s.etapa === 'recebida').length,
      emAnalise: g.filter((s) => s.etapa === 'em_analise').length,
      aguardando: g.filter((s) => s.etapa === 'aguardando_documentos').length,
      paradas: g.filter((s) => parada(s, diasAlerta, agora)).length,
    }),
  );
}

/** Criadas nos últimos 90 dias, por vendedor. */
export function porVendedor(lista: Solicitacao[], agora = Date.now()): LinhaVendedor[] {
  return agrupar(
    lista.filter((s) => agora - new Date(s.criadaEm).getTime() <= 90 * DIA),
    (s) => s.vendedor,
    (k, g) => {
      const ap = g.filter((s) => aprovada(s.etapa));
      return {
        vendedor: k,
        total: g.length,
        emAberto: g.filter((s) => emAberto(s.etapa)).length,
        aprovadas: ap.length,
        recusadas: g.filter((s) => s.etapa === 'recusada').length,
        limiteAprovado: ap.reduce((t, s) => t + (s.limiteAprovado ?? 0), 0),
      };
    },
  );
}

// ---------- Cadastro e crédito por dia e por mês (pedido de 14/12/2026) ----------
// Datas no fuso de São Paulo. "Aprovados" = decididos como aprovados no período (aprovada ou já cadastrada no SIG);
// "Criados no SIG" = cadastrada_em no período. Crédito = limite aprovado.

/** "2026-12-14" no fuso de São Paulo. */
export const diaSP = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

export interface ResumoCredito {
  recebidas: number;
  aprovados: number;
  recusados: number;
  criadosSig: number;
  credito: number;
  /** Crédito ÷ aprovados; null sem aprovado. */
  creditoMedio: number | null;
}

/** Resumo das solicitações cujo evento cai no dia ou no mês `prefixo` ("2026-12-14" ou "2026-12"). */
export function resumoCredito(lista: Solicitacao[], prefixo: string): ResumoCredito {
  const no = (iso: string | null) => !!iso && diaSP(iso).startsWith(prefixo);
  const aprov = lista.filter((s) => aprovada(s.etapa) && no(s.decididaEm));
  const credito = aprov.reduce((t, s) => t + (s.limiteAprovado ?? 0), 0);
  return {
    recebidas: lista.filter((s) => no(s.criadaEm)).length,
    aprovados: aprov.length,
    recusados: lista.filter((s) => s.etapa === 'recusada' && no(s.decididaEm)).length,
    criadosSig: lista.filter((s) => s.etapa === 'cadastrada_sig' && no(s.cadastradaEm)).length,
    credito,
    creditoMedio: aprov.length ? credito / aprov.length : null,
  };
}

/** Um resumo por dia do mês ("2026-12"), até hoje se for o mês corrente. Dias sem nenhum movimento ficam de fora. */
export function diasDoMes(lista: Solicitacao[], mes: string, agora = Date.now()): ({ dia: string } & ResumoCredito)[] {
  const [a, m] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const hoje = diaSP(new Date(agora).toISOString());
  const saida: ({ dia: string } & ResumoCredito)[] = [];
  for (let d = 1; d <= ultimo; d++) {
    const dia = `${mes}-${String(d).padStart(2, '0')}`;
    if (dia > hoje) break;
    const r = resumoCredito(lista, dia);
    if (r.recebidas || r.aprovados || r.recusados || r.criadosSig) saida.push({ dia, ...r });
  }
  return saida;
}

export interface LinhaRanking {
  vendedor: string;
  enviadas: number;
  aprovados: number;
  credito: number;
}

/** Vendedoras que mais mandaram clientes no mês (solicitações abertas no mês), com aprovados e crédito no mês. */
export function rankingVendedoras(lista: Solicitacao[], mes: string): LinhaRanking[] {
  const g = new Map<string, LinhaRanking>();
  const linha = (v: string) => g.get(v) ?? g.set(v, { vendedor: v, enviadas: 0, aprovados: 0, credito: 0 }).get(v)!;
  for (const s of lista) {
    if (diaSP(s.criadaEm).startsWith(mes)) linha(s.vendedor || '-').enviadas++;
    if (aprovada(s.etapa) && s.decididaEm && diaSP(s.decididaEm).startsWith(mes)) {
      const l = linha(s.vendedor || '-');
      l.aprovados++;
      l.credito += s.limiteAprovado ?? 0;
    }
  }
  return [...g.values()].sort((a, b) => b.enviadas - a.enviadas || b.credito - a.credito || a.vendedor.localeCompare(b.vendedor, 'pt-BR'));
}

/** Meses com algum movimento, mais o atual, do mais recente ao mais antigo ("2026-12"). */
export function mesesComMovimento(lista: Solicitacao[], agora = Date.now()): string[] {
  const m = new Set<string>([diaSP(new Date(agora).toISOString()).slice(0, 7)]);
  for (const s of lista) for (const d of [s.criadaEm, s.decididaEm, s.cadastradaEm]) if (d) m.add(diaSP(d).slice(0, 7));
  return [...m].sort().reverse();
}
