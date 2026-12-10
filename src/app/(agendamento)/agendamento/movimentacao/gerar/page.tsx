import { redirect } from 'next/navigation';

/** Gerar e assinar o relatório passou para o Fiscal (10/12/2026); o endereço antigo leva para lá. */
export default async function PaginaGerarMovimentacao({ searchParams }: { searchParams: Promise<{ data?: string; chaves?: string }> }) {
  const { data, chaves } = await searchParams;
  const q = new URLSearchParams();
  if (data) q.set('data', data);
  if (chaves) q.set('chaves', chaves);
  redirect(`/fiscal/movimentacao/gerar${q.size ? `?${q}` : ''}`);
}
