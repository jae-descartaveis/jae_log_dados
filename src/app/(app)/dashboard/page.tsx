import { Dashboard } from '@/components/dashboard/Dashboard';
import { carregarBaseLocal } from '@/lib/dados/fonte-local';

export const dynamic = 'force-dynamic';

export default async function PaginaDashboard() {
  const base = await carregarBaseLocal();
  if ('erro' in base) {
    return <main style={{ padding: 32 }}>{base.erro}</main>;
  }
  return <Dashboard base={base} />;
}
