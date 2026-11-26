import type { SupabaseClient } from '@supabase/supabase-js';
import type { LinhaEquipe, StatusEquipe } from './tipos';

/**
 * Equipe de conferência do dia (Recebimento → Equipe), 26/11/2026.
 * - Livre = sem linha em ag_equipe_dia. Conferindo = alocado num recebimento (à mão ou pelo WMS).
 * - Ocupado (outra demanda) e Faltou só mudam à mão: o WMS não mexe neles.
 * - Pelo WMS: quem lançou produto numa conferência INICIADA (com início e sem fim) passa a "conferindo"
 *   naquele fornecedor/NF, se não estiver assim; quando a conferência termina, volta a livre.
 *   Alocação feita à mão volta a livre quando a contagem do recebimento alocado termina.
 * Sem import de Next: usado pela rota /api/agendamento/wms e pelo robô do GitHub.
 */

interface LinhaBanco {
  conferente: string;
  status: StatusEquipe;
  agendamento_id: number | null;
  fornecedor: string;
  nf: string;
  origem: 'manual' | 'wms';
  atualizado_em: string;
}

/** Usuário do WMS a partir do nome: "Jorge Henrique" → "jorge.henrique". */
export const usuarioWmsDoNome = (nome: string) =>
  nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '.');

/**
 * Situação de todos os conferentes ativos no dia (os sem linha aparecem livres). naEquipe: padrão, ou extra
 * com linha no dia (adicionado à mão ou pelo WMS); os extras fora da equipe vêm para o botão de adicionar.
 */
export async function lerEquipe(sb: SupabaseClient, dia: string): Promise<LinhaEquipe[]> {
  const [{ data: confs }, { data: linhas }] = await Promise.all([
    sb.from('ag_conferentes').select('nome, padrao, almoco_inicio, almoco_fim').eq('ativo', true).order('nome'),
    sb.from('ag_equipe_dia').select('conferente, status, agendamento_id, fornecedor, nf, origem, atualizado_em').eq('dia', dia),
  ]);
  const por = new Map(((linhas ?? []) as LinhaBanco[]).map((l) => [l.conferente, l]));
  return (confs ?? []).map((c) => {
    const l = por.get(c.nome as string);
    return {
      conferente: c.nome as string,
      status: l?.status ?? 'livre',
      agendamentoId: l?.agendamento_id ?? null,
      fornecedor: l?.fornecedor ?? '',
      nf: l?.nf ?? '',
      origem: l?.origem ?? 'manual',
      atualizadoEm: l?.atualizado_em ?? null,
      padrao: c.padrao !== false,
      naEquipe: c.padrao !== false || !!l,
      almocoInicio: (c.almoco_inicio as string) ?? '',
      almocoFim: (c.almoco_fim as string) ?? '',
    };
  });
}

/** Conferência em andamento no WMS: quem está nela e de qual fornecedor/NF. */
export interface ConferenciaAtiva {
  nf: string;
  fornecedor: string;
  agendamentoId: number | null;
  usuarios: string[];
  /** Conferência já terminou (fim declarado)? */
  terminou: boolean;
}

/**
 * Aplica o WMS na equipe do dia. `conferencias` traz todas as NFs do dia no WMS; `contagemTerminada` diz,
 * por agendamento, se a contagem do carro já terminou (para soltar quem foi alocado à mão). Devolve quantas linhas mudou.
 */
export async function atualizarEquipePeloWms(sb: SupabaseClient, dia: string, conferencias: ConferenciaAtiva[], contagemTerminada: Map<number, boolean>): Promise<number> {
  const [{ data: confs }, { data: linhas }] = await Promise.all([
    sb.from('ag_conferentes').select('nome, usuario_wms').eq('ativo', true),
    sb.from('ag_equipe_dia').select('conferente, status, agendamento_id, fornecedor, nf, origem, atualizado_em').eq('dia', dia),
  ]);
  const nomeDoUsuario = new Map((confs ?? []).map((c) => [String(c.usuario_wms || usuarioWmsDoNome(c.nome as string)).toLowerCase(), c.nome as string]));
  // Quem está numa conferência iniciada e não terminada (se estiver em duas, fica a primeira).
  const emConferencia = new Map<string, ConferenciaAtiva>();
  for (const c of conferencias.filter((x) => !x.terminou))
    for (const u of c.usuarios) {
      const nome = nomeDoUsuario.get(u.toLowerCase());
      if (nome && !emConferencia.has(nome)) emConferencia.set(nome, c);
    }

  const por = new Map(((linhas ?? []) as LinhaBanco[]).map((l) => [l.conferente, l]));
  const agora = new Date().toISOString();
  let mudou = 0;
  for (const nome of new Set([...nomeDoUsuario.values()])) {
    const l = por.get(nome);
    if (l && (l.status === 'ocupado' || l.status === 'faltou')) continue; // bloqueados: só à mão
    const c = emConferencia.get(nome);
    if (c) {
      if (l?.status === 'conferindo' && l.nf === c.nf) continue;
      const { error } = await sb.from('ag_equipe_dia').upsert({ dia, conferente: nome, status: 'conferindo', agendamento_id: c.agendamentoId, fornecedor: c.fornecedor, nf: c.nf, origem: 'wms', atualizado_em: agora });
      if (error) throw new Error(error.message);
      mudou++;
    } else if (l?.status === 'conferindo') {
      const soltar = l.origem === 'wms' || (l.agendamento_id !== null && contagemTerminada.get(Number(l.agendamento_id)) === true);
      if (!soltar) continue;
      const { error } = await sb.from('ag_equipe_dia').upsert({ dia, conferente: nome, status: 'livre', agendamento_id: null, fornecedor: '', nf: '', origem: 'wms', atualizado_em: agora });
      if (error) throw new Error(error.message);
      mudou++;
    }
  }
  return mudou;
}
