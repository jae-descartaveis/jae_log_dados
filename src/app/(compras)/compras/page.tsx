import { redirect } from 'next/navigation';
import { PainelCompras } from '@/components/compras/PainelCompras';
import { Topo } from '@/components/comum/Topo';
import { hojeSP } from '@/lib/compras/coleta';
import { usuarioCompras } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * Início do Compras. Por enquanto (04/12/2026) mostra só a ESTRUTURA VISUAL, com dados ilustrativos, nas 4 abas do
 * artefato diário; os números reais entram com os cálculos (ver docs/compras/ESTRUTURA.md e REGRAS.md).
 */
export default async function PaginaCompras() {
  const usuario = await usuarioCompras();
  if (!usuario) redirect('/inicio');
  return (
    <>
      <Topo usuario={usuario} ativo="cpInicio" sistema="compras" />
      <PainelCompras hoje={hojeSP()} />
    </>
  );
}
