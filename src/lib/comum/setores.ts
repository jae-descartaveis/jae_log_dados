/** Setor de origem da conta (tela Usuários, 16/12/2026; coluna perfis.setor, migração 0075). Só informativo. */
export const SETORES = ['logistica', 'comercial', 'compras', 'fiscal', 'financeiro', 'admin'] as const;
export type Setor = (typeof SETORES)[number];
export const NOME_SETOR: Record<Setor, string> = {
  logistica: 'Logística',
  comercial: 'Comercial',
  compras: 'Compras',
  fiscal: 'Fiscal',
  financeiro: 'Financeiro',
  admin: 'Admin',
};
export const lerSetor = (v: unknown): Setor | null => (SETORES.includes(String(v ?? '') as Setor) ? (String(v) as Setor) : null);
