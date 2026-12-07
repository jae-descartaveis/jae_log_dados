import { redirect } from 'next/navigation';

/** Estoque (07/12/2026): por enquanto a única tela é o Picking. */
export default function PaginaEstoque() {
  redirect('/estoque/picking');
}
