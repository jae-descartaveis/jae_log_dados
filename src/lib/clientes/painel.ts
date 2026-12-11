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
