import { DadosAgendamento } from '@/components/agendamento/DadosAgendamento';
import { carregarAgendamento } from '@/lib/agendamento/banco';
import { DIAS_CARREGADOS, hojeSP, somarDias } from '@/lib/agendamento/regras';
import { supabaseServidor, usuarioAgendamento } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * Layout do Agendamento: carrega cadastros, parâmetros e os agendamentos a partir de DIAS_CARREGADOS dias atrás
 * (com todo o futuro) e mantém entre as telas. Períodos mais antigos são pedidos pela tela quando precisa
 * (garantir em DadosAgendamento); antes de 02/12/2026 carregava a base inteira a cada atualização.
 */
export default async function LayoutAgendamento({ children }: { children: React.ReactNode }) {
  const hoje = hojeSP();
  const desde = somarDias(hoje, -DIAS_CARREGADOS);
  // Sem acesso ao Agendamento, as páginas redirecionam; aqui só não carrega nada.
  const usuario = await usuarioAgendamento();
  const dados = usuario
    ? await carregarAgendamento(await supabaseServidor(), desde)
    : { lista: [], cadastros: { tiposVeiculo: [], tiposProduto: [], tiposCarga: [], locais: [], compradores: [], conferentes: [], tiposRecebimento: [], fornecedores: [], solicitantes: [] }, janela: undefined };
  return (
    <DadosAgendamento hoje={hoje} desde={desde} inicial={dados.lista} cadastros={dados.cadastros} janela={dados.janela ?? (await import('@/lib/agendamento/banco')).JANELA_PADRAO}>
      {children}
    </DadosAgendamento>
  );
}
