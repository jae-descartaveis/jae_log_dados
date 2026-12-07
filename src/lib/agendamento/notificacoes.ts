/** Notificações do Agendamento (07/12/2026): o que o sino da barra superior mostra. Tipos usados na tela e no servidor. */
export interface NotificacaoAgendamento {
  id: number;
  tipo: string;
  titulo: string;
  texto: string;
  link: string | null;
  criadoEm: string;
  lidaEm: string | null;
}
