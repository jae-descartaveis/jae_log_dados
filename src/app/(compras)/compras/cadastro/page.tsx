import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import s from '@/app/(monitoramento)/importar/importar.module.css';
import { supabaseServidor, usuarioCompras } from '@/lib/supabase/servidor';
import { ImportarCadastro } from './ImportarCadastro';

export const dynamic = 'force-dynamic';

/** Cadastro do Compras (07/12/2026): importa a aba "matriz" do Excel do setor (comprador, Código Compras, família...). */
export default async function PaginaCadastroCompras() {
  const usuario = await usuarioCompras();
  if (!usuario) redirect('/inicio');
  if (usuario.papel === 'leitor') redirect('/compras');
  const { data: ultima } = await (await supabaseServidor())
    .from('cp_cadastro_importacoes')
    .select('em, arquivo, itens, grupos, usuario')
    .order('em', { ascending: false })
    .limit(1)
    .maybeSingle();
  return (
    <>
      <Topo usuario={usuario} ativo="cpCadastro" sistema="compras" />
      <main className={s.pagina}>
        <h1 className={s.titulo}>Cadastro do Compras</h1>
        <p className={s.sub}>
          Excel de acompanhamento de compras (.xlsx), aba &quot;matriz&quot;. Cada importação troca o cadastro inteiro: comprador e prazo, Código Compras
          (grupo), observação (NOVO, VENDA CASADA), fornecedor e família. Estoque, vendas e pendentes vêm do SIG2000.
          {ultima &&
            ` Última importação: ${ultima.arquivo || 'sem nome'} (${ultima.itens} itens, ${ultima.grupos} grupos) em ${new Date(ultima.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}${ultima.usuario ? `, por ${ultima.usuario}` : ''}.`}
        </p>
        <ImportarCadastro />
      </main>
    </>
  );
}
