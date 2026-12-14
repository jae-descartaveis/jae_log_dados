import { redirect } from 'next/navigation';
import { ArquivoClientes } from '@/components/clientes/ArquivoClientes';
import { Topo } from '@/components/comum/Topo';
import { carregarArquivo } from '@/lib/clientes/arquivo';
import { usuarioArquivoClientes } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Arquivo (0062): consulta de todas as solicitações com documentos e prazos de guarda. Só cadastro e administradores. */
export default async function PaginaArquivoClientes() {
  const usuario = await usuarioArquivoClientes();
  if (!usuario) redirect('/clientes');
  const { linhas, descartes } = await carregarArquivo();
  return (
    <>
      <Topo usuario={usuario} ativo="cliArquivo" sistema="clientes" />
      <ArquivoClientes linhas={linhas} descartes={descartes} agora={Date.now()} />
    </>
  );
}
