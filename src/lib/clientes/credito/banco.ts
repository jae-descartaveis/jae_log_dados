import 'server-only';
import { supabaseServidor } from '@/lib/supabase/servidor';
import type { Analise, Regra } from './tipos';

/** Leitura do agente de crédito com a sessão de quem está logado (o RLS só libera cadastro e consulta). */

type Linha = Record<string, unknown>;
const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

export async function ultimaAnalise(solicitacaoId: string): Promise<Analise | null> {
  const sb = await supabaseServidor();
  const { data } = await sb.from('cli_credito_analises').select('*').eq('solicitacao_id', solicitacaoId).order('criada_em', { ascending: false }).limit(1);
  const l = data?.[0] as Linha | undefined;
  if (!l) return null;
  return {
    id: txt(l.id),
    solicitacaoId: txt(l.solicitacao_id),
    origem: l.origem as Analise['origem'],
    situacao: l.situacao as Analise['situacao'],
    criadaEm: txt(l.criada_em),
    concluidaEm: l.concluida_em ? txt(l.concluida_em) : null,
    consultas: (l.consultas ?? []) as Analise['consultas'],
    fatores: (l.fatores ?? {}) as Analise['fatores'],
    regras: (l.regras ?? []) as Analise['regras'],
    casos: (l.casos ?? []) as Analise['casos'],
    recomendacao: (l.recomendacao ?? null) as Analise['recomendacao'],
    limiteSugerido: num(l.limite_sugerido),
    condicaoSugerida: txt(l.condicao_sugerida),
    confianca: num(l.confianca),
    parecer: txt(l.parecer),
    encaminhamento: txt(l.encaminhamento),
    aprovadaAutomaticamente: l.aprovada_automaticamente === true,
    modelo: txt(l.modelo),
    erro: txt(l.erro),
  };
}

export interface ConfigAgente {
  modo: 'desligado' | 'sugestao' | 'automatico';
  alcada: number;
  confiancaMinima: number;
  fontesObrigatorias: string[];
  usuarioId: string;
  modoCobranca: string;
  prazoPagamento: string;
}

export async function carregarAgente(): Promise<{ regras: Regra[]; cfg: ConfigAgente }> {
  const sb = await supabaseServidor();
  const [r, c] = await Promise.all([
    sb.from('cli_credito_regras').select('*').order('ordem').order('id'),
    sb.from('cli_config').select('chave, valor').like('chave', 'agente_%'),
  ]);
  const m = new Map((c.data ?? []).map((l) => [txt(l.chave), txt(l.valor)]));
  const modo = m.get('agente_modo');
  return {
    regras: ((r.data ?? []) as Linha[]).map((l) => ({
      id: Number(l.id),
      ordem: Number(l.ordem),
      ativo: l.ativo === true,
      tipoCliente: l.tipo_cliente as Regra['tipoCliente'],
      nome: txt(l.nome),
      fator: txt(l.fator),
      operador: l.operador as Regra['operador'],
      valor: txt(l.valor),
      efeito: l.efeito as Regra['efeito'],
      parametro: num(l.parametro),
      explicacao: txt(l.explicacao),
    })),
    cfg: {
      modo: modo === 'automatico' || modo === 'desligado' ? modo : 'sugestao',
      alcada: Number(m.get('agente_alcada')) || 0,
      confiancaMinima: Number(m.get('agente_confianca_minima') ?? 0.8) || 0.8,
      fontesObrigatorias: (m.get('agente_fontes_obrigatorias') ?? '').split(',').map((x) => x.trim()).filter(Boolean),
      usuarioId: m.get('agente_usuario_id') ?? '',
      modoCobranca: m.get('agente_modo_cobranca') ?? '',
      prazoPagamento: m.get('agente_prazo_pagamento') ?? '',
    },
  };
}
