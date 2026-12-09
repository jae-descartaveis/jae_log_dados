import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { Consulta } from '@/components/estoque/Consulta';
import { normalizarCodigo } from '@/lib/estoque/picking';
import { usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Consulta do Estoque (09/12/2026): SIG2000 + WMS por produto. ?codigo=000479-0 abre o detalhe do produto. */
export default async function PaginaConsulta({ searchParams }: { searchParams: Promise<{ codigo?: string }> }) {
  const usuario = await usuarioEstoque();
  if (!usuario) redirect('/inicio');
  const { codigo } = await searchParams;
  return (
    <>
      <Topo usuario={usuario} ativo="estConsulta" sistema="estoque" />
      <Consulta codigoInicial={normalizarCodigo(codigo ?? '')} podeEditar={usuario.papel !== 'leitor'} />
    </>
  );
}
