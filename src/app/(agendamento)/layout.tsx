import { DadosAgendamento } from '@/components/agendamento/DadosAgendamento';
import { agendamentosExemplo, CADASTROS_EXEMPLO } from '@/lib/agendamento/exemplo';
import { hojeSP } from '@/lib/agendamento/regras';

/** Layout do Agendamento: mantém os dados (protótipo, em memória) ao trocar entre Agenda, Recebimento e Agendamento diário. */
export default function LayoutAgendamento({ children }: { children: React.ReactNode }) {
  const hoje = hojeSP();
  return (
    <DadosAgendamento hoje={hoje} inicial={agendamentosExemplo(hoje)} cadastros={CADASTROS_EXEMPLO}>
      {children}
    </DadosAgendamento>
  );
}
