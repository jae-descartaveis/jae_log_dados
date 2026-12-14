/** Notificações do sino (07/12/2026): o que o sino da barra superior mostra. Tipos usados na tela e no servidor. */
export interface NotificacaoAgendamento {
  id: number;
  tipo: string;
  titulo: string;
  texto: string;
  link: string | null;
  criadoEm: string;
  lidaEm: string | null;
}

/** Sistema do sino (10/12/2026): cada um tem os seus avisos. Cadastro de Clientes desde 14/12/2026 (migração 0063). */
export type SistemaSino = 'agendamento' | 'fiscal' | 'clientes';
