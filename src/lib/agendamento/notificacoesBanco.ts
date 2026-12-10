import type { SupabaseClient } from '@supabase/supabase-js';
import type { NotificacaoAgendamento, SistemaSino } from './notificacoes';

/**
 * Notificações do sino (07/12/2026), só no servidor. Gravação com a chave secreta. Desde 10/12/2026 cada aviso é de
 * um sistema: o Agendamento é avisado quando uma devolução é liberada, o Fiscal quando chega uma nova.
 */

export interface NovaNotificacao {
  tipo: string;
  titulo: string;
  texto: string;
  link: string | null;
}

async function gravar(sb: SupabaseClient, ids: string[], n: NovaNotificacao, sistema: SistemaSino): Promise<number> {
  if (!ids.length) return 0;
  const { error } = await sb.from('ag_notificacoes').insert(ids.map((usuario_id) => ({ usuario_id, sistema, ...n })));
  if (error) throw new Error(error.message);
  return ids.length;
}

/** Avisa todos os operadores ativos do Agendamento, menos quem fez a ação. Devolve quantos foram avisados. */
export async function notificarOperadores(sb: SupabaseClient, n: NovaNotificacao, exceto: string | null): Promise<number> {
  const { data, error } = await sb.from('perfis').select('id').eq('ativo', true).eq('papel_agendamento', 'operador');
  if (error) throw new Error(error.message);
  return gravar(sb, (data ?? []).map((p) => String(p.id)).filter((id) => id !== exceto), n, 'agendamento');
}

/** Avisa operadores e administradores ativos do Fiscal (10/12/2026), menos quem fez a ação. */
export async function notificarFiscais(sb: SupabaseClient, n: NovaNotificacao, exceto: string | null): Promise<number> {
  const { data, error } = await sb.from('perfis').select('id').eq('ativo', true).in('papel_fiscal', ['operador', 'admin']);
  if (error) throw new Error(error.message);
  return gravar(sb, (data ?? []).map((p) => String(p.id)).filter((id) => id !== exceto), n, 'fiscal');
}

/** As 30 mais recentes da pessoa no sistema (lidas e não lidas). */
export async function listarNotificacoes(sb: SupabaseClient, usuarioId: string, sistema: SistemaSino): Promise<NotificacaoAgendamento[]> {
  const ler = (comSistema: boolean) => {
    let q = sb.from('ag_notificacoes').select('id,tipo,titulo,texto,link,criado_em,lida_em').eq('usuario_id', usuarioId);
    if (comSistema) q = q.eq('sistema', sistema);
    return q.order('criado_em', { ascending: false }).limit(30);
  };
  let { data, error } = await ler(true);
  // Banco ainda sem a migração 0049: só existem avisos do Agendamento.
  if (error && /sistema/.test(error.message)) ({ data, error } = sistema === 'agendamento' ? await ler(false) : { data: [], error: null });
  if (error) throw new Error(error.message);
  return (data ?? []).map((l) => ({ id: Number(l.id), tipo: l.tipo, titulo: l.titulo, texto: l.texto, link: l.link, criadoEm: l.criado_em, lidaEm: l.lida_em }));
}

/** Marca como lidas: uma (id) ou todas as da pessoa no sistema. */
export async function marcarLidas(sb: SupabaseClient, usuarioId: string, id: number | null, sistema: SistemaSino): Promise<void> {
  const marcar = (comSistema: boolean) => {
    let q = sb.from('ag_notificacoes').update({ lida_em: new Date().toISOString() }).eq('usuario_id', usuarioId).is('lida_em', null);
    if (id) q = q.eq('id', id);
    else if (comSistema) q = q.eq('sistema', sistema);
    return q;
  };
  let { error } = await marcar(true);
  // Banco ainda sem a migração 0049: só existem avisos do Agendamento.
  if (error && /sistema/.test(error.message)) ({ error } = await marcar(false));
  if (error) throw new Error(error.message);
}
