import { redirect } from 'next/navigation';

/** Entrada do Fiscal (10/12/2026): abre em Devoluções. */
export default function PaginaFiscal() {
  redirect('/fiscal/devolucoes');
}
