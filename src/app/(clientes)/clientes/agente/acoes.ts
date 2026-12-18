'use server';

import { revalidatePath } from 'next/cache';
import { supabaseAdmin, usuarioPortal } from '@/lib/supabase/servidor';
import type { DadosRegra, Resposta } from '../acoes';

/**
 * Aba Agente (18/12/2026): só administrador do portal. Grava com a chave do servidor depois de conferir o usuário
 * (as analistas do cadastro não mudam o agente que é comparado com elas).
 */

const falha = (e: unknown): Resposta => ({ ok: false, erro: e instanceof Error ? e.message : 'Erro inesperado.' });

async function exigirAdmin(): Promise<{ id: string } | Resposta> {
  const u = await usuarioPortal();
  if (!u || !u.administrador) return { ok: false, erro: 'Só administrador do portal altera o agente.' };
  return { id: u.id };
}

async function gravarConfig(valores: [string, string][]): Promise<Resposta | null> {
  const sb = supabaseAdmin();
  for (const [chave, valor] of valores) {
    const { error } = await sb.from('cli_config').upsert({ chave, valor }, { onConflict: 'chave' });
    if (error) return { ok: false, erro: error.message };
  }
  revalidatePath('/clientes', 'layout');
  return null;
}

export interface DadosConfigAdmin {
  alcada: number;
  limiteMinimo: number;
  confiancaMinima: number;
  fontesObrigatorias: string[];
  modoCobranca: string;
  prazoPagamento: string;
  usuarioId: string;
  pilotoDias: number;
}

export async function salvarFuncionamento(c: DadosConfigAdmin): Promise<Resposta> {
  try {
    const u = await exigirAdmin();
    if ('ok' in u) return u;
    if (!Number.isFinite(c.alcada) || c.alcada < 0 || c.alcada > 1e7) return { ok: false, erro: 'Limite máximo inválido.' };
    if (!Number.isFinite(c.limiteMinimo) || c.limiteMinimo < 0 || c.limiteMinimo > c.alcada) return { ok: false, erro: 'O limite mínimo da faixa precisa ficar entre 0 e o máximo.' };
    if (!(c.confiancaMinima >= 0.5 && c.confiancaMinima <= 1)) return { ok: false, erro: 'Confiança mínima: de 50% a 100%.' };
    if (!(c.pilotoDias >= 1 && c.pilotoDias <= 60)) return { ok: false, erro: 'Duração do piloto: de 1 a 60 dias.' };
    if (c.usuarioId) {
      const { data } = await supabaseAdmin().from('perfis').select('id').eq('id', c.usuarioId).eq('ativo', true).eq('papel_clientes', 'admin').maybeSingle();
      if (!data) return { ok: false, erro: 'O usuário que assina pelo agente precisa ser ativo e do perfil Cadastro.' };
    }
    const fontes = c.fontesObrigatorias.filter((f) => ['receita', 'sintegra', 'serasa', 'sig'].includes(f));
    const r = await gravarConfig([
      ['agente_alcada', String(Math.round(c.alcada * 100) / 100)],
      ['agente_limite_minimo', String(Math.round(c.limiteMinimo * 100) / 100)],
      ['agente_confianca_minima', String(c.confiancaMinima)],
      ['agente_fontes_obrigatorias', fontes.join(',')],
      ['agente_modo_cobranca', c.modoCobranca.trim().toUpperCase()],
      ['agente_prazo_pagamento', c.prazoPagamento.trim()],
      ['agente_usuario_id', c.usuarioId],
      ['agente_piloto_dias', String(Math.round(c.pilotoDias))],
    ]);
    return r ?? { ok: true, mensagem: 'Funcionamento salvo.' };
  } catch (e) {
    return falha(e);
  }
}

/** Liga o piloto (modo sugestão, conta os dias a partir de agora), desliga o agente ou ativa o automático. */
export async function mudarModo(modo: 'piloto' | 'desligado' | 'automatico'): Promise<Resposta> {
  try {
    const u = await exigirAdmin();
    if ('ok' in u) return u;
    if (modo === 'automatico') {
      const { data } = await supabaseAdmin().from('cli_config').select('chave, valor').in('chave', ['agente_alcada', 'agente_modo_cobranca', 'agente_prazo_pagamento', 'agente_usuario_id']);
      const m = new Map((data ?? []).map((l) => [String(l.chave), String(l.valor ?? '')]));
      const falta = [
        !(Number(m.get('agente_alcada')) > 0) && 'limite máximo da faixa',
        !m.get('agente_modo_cobranca') && 'modo de cobrança',
        !m.get('agente_prazo_pagamento') && 'prazo de pagamento',
        !m.get('agente_usuario_id') && 'usuário que assina pelo agente',
      ].filter(Boolean);
      if (falta.length) return { ok: false, erro: `Antes do automático, preencha em Funcionamento: ${falta.join(', ')}.` };
    }
    const valores: [string, string][] =
      modo === 'piloto'
        ? [['agente_modo', 'sugestao'], ['agente_piloto_inicio', new Date().toISOString()]]
        : [['agente_modo', modo]];
    const r = await gravarConfig(valores);
    return r ?? { ok: true, mensagem: modo === 'piloto' ? 'Piloto iniciado: o agente analisa e só sugere.' : modo === 'desligado' ? 'Agente desligado.' : 'Modo automático ativado.' };
  } catch (e) {
    return falha(e);
  }
}

export async function salvarRegra(p: DadosRegra): Promise<Resposta> {
  try {
    const u = await exigirAdmin();
    if ('ok' in u) return u;
    const sb = supabaseAdmin();
    const campos: Record<string, unknown> = { atualizada_em: new Date().toISOString(), atualizada_por: u.id };
    for (const k of ['ordem', 'ativo', 'tipo_cliente', 'nome', 'fator', 'operador', 'valor', 'efeito', 'parametro', 'explicacao'] as const)
      if (p[k] !== undefined) campos[k] = typeof p[k] === 'string' ? (p[k] as string).trim() : p[k];
    if (typeof campos.fator === 'string') campos.fator = (campos.fator as string).toLowerCase();
    if (p.id) {
      const { error, data } = await sb.from('cli_credito_regras').update(campos).eq('id', p.id).select('id');
      if (error) return { ok: false, erro: traduz(error.message) };
      if (!data?.length) return { ok: false, erro: 'Regra não encontrada.' };
      revalidatePath('/clientes', 'layout');
      return { ok: true, mensagem: 'Regra atualizada.' };
    }
    if (!campos.nome || !campos.fator || !campos.operador || !campos.efeito) return { ok: false, erro: 'Regra incompleta: preencha nome, fator, comparação e efeito.' };
    const { data: ult } = await sb.from('cli_credito_regras').select('ordem').order('ordem', { ascending: false }).limit(1);
    const { error } = await sb.from('cli_credito_regras').insert({ ativo: true, tipo_cliente: 'todos', ordem: (Number(ult?.[0]?.ordem) || 0) + 1, ...campos });
    if (error) return { ok: false, erro: traduz(error.message) };
    revalidatePath('/clientes', 'layout');
    return { ok: true, mensagem: 'Regra incluída.' };
  } catch (e) {
    return falha(e);
  }
}

const traduz = (m: string) =>
  /check|not-null|null value/i.test(m) ? 'Regra incompleta: confira o fator, a comparação, o efeito e o valor do efeito.' : /invalid input/i.test(m) ? 'Valor inválido. Use só números no valor do efeito.' : m;
