import type { SupabaseClient } from '@supabase/supabase-js';
import type { NotificacaoAgendamento } from './notificacoes';

/** Notificações do Agendamento (07/12/2026), só no servidor. Gravação com a chave secreta. */

export interface NovaNotificacao {
  tipo: string;
  titulo: string;
  texto: string;
  link: string | null;
}

/** Avisa todos os operadores ativos do Agendamento, menos quem fez a ação. Devolve quantos foram avisados. */
export async function notificarOperadores(sb: SupabaseClient, n: NovaNotificacao, exceto: string | null): Promise<number> {
  const { data, error } = await sb.from('perfis').select('id').eq('ativo', true).eq('papel_agendamento', 'operador');
  if (error) throw new Error(error.message);
  const ids = (data ?? []).map((p) => String(p.id)).filter((id) => id !== exceto);
  if (!ids.length) return 0;
  const { error: e2 } = await sb.from('ag_notificacoes').insert(ids.map((usuario_id) => ({ usuario_id, ...n })));
  if (e2) throw new Error(e2.message);
  return ids.length;
}

/** As 30 mais recentes da pessoa (lidas e não lidas). */
export async function listarNotificacoes(sb: SupabaseClient, usuarioId: string): Promise<NotificacaoAgendamento[]> {
  const { data, error } = await sb
    .from('ag_notificacoes')
    .select('id,tipo,titulo,texto,link,criado_em,lida_em')
    .eq('usuario_id', usuarioId)
    .order('criado_em', { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);
  return (data ?? []).map((l) => ({ id: Number(l.id), tipo: l.tipo, titulo: l.titulo, texto: l.texto, link: l.link, criadoEm: l.criado_em, lidaEm: l.lida_em }));
}

/** Marca como lidas: uma (id) ou todas as da pessoa. */
export async function marcarLidas(sb: SupabaseClient, usuarioId: string, id: number | null): Promise<void> {
  let q = sb.from('ag_notificacoes').update({ lida_em: new Date().toISOString() }).eq('usuario_id', usuarioId).is('lida_em', null);
  if (id) q = q.eq('id', id);
  const { error } = await q;
  if (error) throw new Error(error.message);
}
