import { redirect } from 'next/navigation';
import { Dashboard } from '@/components/monitoramento/dashboard/Dashboard';
import { carregarBase } from '@/lib/monitoramento/dados/fonte-banco';
import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * O período fica no endereço (?visao=semana&periodo=2026-W47): trocar o período
 * faz o servidor buscar só aquela fatia do banco (otimização, item 51).
 */
export default async function PaginaDashboard({ searchParams }: { searchParams: Promise<{ visao?: string; periodo?: string }> }) {
  const usuario = await usuarioAtual();
  if (!usuario) redirect('/sem-acesso');
  const sp = await searchParams;
  const base = await carregarBase(await supabaseServidor(), { visao: sp.visao, periodo: sp.periodo });
  return <Dashboard base={base} usuario={usuario} />;
}
