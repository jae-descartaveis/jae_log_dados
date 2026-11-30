/**
 * Chamada de ação de servidor (server action) com aviso claro quando o sistema foi atualizado com a tela aberta.
 *
 * No Next 15 o identificador de cada ação muda a cada deploy (a não ser que NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
 * esteja fixa na Vercel). Uma guia aberta antes do deploy chama o identificador antigo e o Next responde
 * "Server Action ... was not found on the server" (30/11/2026, ao salvar agendamento novo na Agenda).
 */
const VERSAO_ANTIGA = /was not found on the server|Failed to find Server Action/i;

export const AVISO_VERSAO_ANTIGA =
  'O sistema foi atualizado enquanto esta tela estava aberta e nada foi gravado. Copie o que digitou, recarregue a página (F5) e salve de novo.';

export async function chamarAcao<T>(acao: () => Promise<T>): Promise<T> {
  try {
    return await acao();
  } catch (e) {
    if (e instanceof Error && VERSAO_ANTIGA.test(e.message)) throw new Error(AVISO_VERSAO_ANTIGA);
    throw e;
  }
}
