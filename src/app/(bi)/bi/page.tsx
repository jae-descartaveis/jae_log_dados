import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { usuarioBi } from '@/lib/supabase/servidor';
import s from './bi.module.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'BI Vendas' };

/**
 * BI Vendas (17/12/2026): a barra do portal e, embaixo, a página pronta do BI (public/bi/index.html), que lê /api/bi.
 * O acesso é dado em Usuários (perfis.papel_bi); a migração 0079 repassa para bi.acessos, conferida na entrega dos dados.
 */
export default async function PaginaBi() {
  const usuario = await usuarioBi();
  if (!usuario) redirect('/sem-acesso');
  return (
    <div className={s.tela}>
      <Topo usuario={usuario} ativo="biPainel" sistema="bi" />
      <iframe src="/bi/index.html" title="BI Vendas" className={s.quadro} />
    </div>
  );
}
