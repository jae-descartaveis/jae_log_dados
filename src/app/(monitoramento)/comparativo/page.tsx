import { redirect } from 'next/navigation';
import { Comparativo } from '@/components/monitoramento/comparativo/Comparativo';
import { Topo } from '@/components/comum/Topo';
import { carregarComparativo } from '@/lib/monitoramento/dados/fonte-banco';
import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * Comparativo entre dois períodos (item 52). Os períodos ficam no endereço:
 * /comparativo?tipo=mes&a=2026-10&b=2026-11 (igualar=0 compara os períodos inteiros).
 */
export default async function PaginaComparativo({ searchParams }: { searchParams: Promise<{ tipo?: string; a?: string; b?: string; igualar?: string; ind?: string }> }) {
  const usuario = await usuarioAtual();
  if (!usuario) redirect('/sem-acesso');
  const dados = await carregarComparativo(await supabaseServidor(), await searchParams);
  return (
    <>
      <Topo usuario={usuario} ativo="comparativo" />
      {/* key: troca de período remonta a tela (fecha expansões e reseta campos do intervalo livre). */}
      <Comparativo key={`${dados.tipo}|${dados.chaveA}|${dados.chaveB}|${dados.igualar}|${dados.indicadores.join()}|${dados.carregado}`} dados={dados} />
    </>
  );
}
