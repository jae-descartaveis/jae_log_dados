import { redirect } from 'next/navigation';
import { AoVivo } from '@/components/monitoramento/ao-vivo/AoVivo';
import { Topo } from '@/components/comum/Topo';
import { hojeSaoPaulo } from '@/lib/monitoramento/google/planilha-diaria';
import { usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/** Dia em andamento, lido direto da planilha diária (item 57). */
export default async function PaginaAoVivo() {
  const usuario = await usuarioAtual();
  if (!usuario) redirect('/sem-acesso');
  return (
    <>
      <Topo usuario={usuario} ativo="aoVivo" />
      <AoVivo hoje={hojeSaoPaulo()} podeEnviar={usuario.papel !== 'leitor'} />
    </>
  );
}
