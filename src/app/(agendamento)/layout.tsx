import { DadosAgendamento } from '@/components/agendamento/DadosAgendamento';
import { carregarAgendamento } from '@/lib/agendamento/banco';
import { hojeSP } from '@/lib/agendamento/regras';
import { supabaseServidor, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Layout do Agendamento: carrega agendamentos, cadastros e parâmetros do banco uma vez e mantém entre as telas. */
export default async function LayoutAgendamento({ children }: { children: React.ReactNode }) {
  const hoje = hojeSP();
  // Sem acesso ao Agendamento, as páginas redirecionam; aqui só não carrega nada.
  const usuario = await usuarioAgendamento();
  const dados = usuario
    ? await carregarAgendamento(await supabaseServidor())
    : { lista: [], cadastros: { tiposVeiculo: [], tiposProduto: [], tiposCarga: [], locais: [], compradores: [], conferentes: [], tiposRecebimento: [], fornecedores: [], solicitantes: [] }, janela: undefined };
  return (
    <DadosAgendamento hoje={hoje} inicial={dados.lista} cadastros={dados.cadastros} janela={dados.janela ?? (await import('@/lib/agendamento/banco')).JANELA_PADRAO}>
      {children}
    </DadosAgendamento>
  );
}
