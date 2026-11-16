import { redirect } from 'next/navigation';
import { Dashboard } from '@/components/dashboard/Dashboard';
import { carregarBase } from '@/lib/dados/fonte-banco';
import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

export default async function PaginaDashboard() {
  const usuario = await usuarioAtual();
  if (!usuario) redirect('/sem-acesso');
  const base = await carregarBase(await supabaseServidor());
  return <Dashboard base={base} usuario={usuario} />;
}
