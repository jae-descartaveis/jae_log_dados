import { redirect } from 'next/navigation';

/** O histórico virou a própria tela de Movimentação do Agendamento (10/12/2026). */
export default function PaginaHistoricoMovimentacao() {
  redirect('/agendamento/movimentacao');
}
