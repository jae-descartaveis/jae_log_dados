import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import s from '@/app/(monitoramento)/importar/importar.module.css';
import { GALPOES } from '@/lib/estoque/picking';
import { supabaseAdmin, usuarioEstoque } from '@/lib/supabase/servidor';
import { ImportarPicking } from './ImportarPicking';

export const dynamic = 'force-dynamic';

/**
 * Importar planilha do galpão (07/12/2026, só administrador do Estoque): carrega a aba PICKING de uma planilha
 * "GP xx Armazenagem & Endereçamento" e troca todas as posições daquele galpão. Serviu para a base inicial.
 */
export default async function PaginaImportarPicking() {
  const usuario = await usuarioEstoque();
  if (!usuario) redirect('/inicio');
  if (usuario.papel !== 'admin') redirect('/estoque/picking');
  const sb = supabaseAdmin();
  const contagens = await Promise.all(GALPOES.map(async (g) => [g, (await sb.from('est_picking').select('id', { count: 'exact', head: true }).eq('galpao', g)).count ?? 0] as const));
  const { data: ultimas } = await sb.from('est_importacoes').select('em, galpao, arquivo, posicoes, usuario').order('em', { ascending: false }).limit(3);
  return (
    <>
      <Topo usuario={usuario} ativo="estImportar" sistema="estoque" />
      <main className={s.pagina}>
        <h1 className={s.titulo}>Importar planilha do galpão</h1>
        <p className={s.sub}>
          Planilha &quot;GP xx Armazenagem &amp; Endereçamento&quot; (.xlsx ou .xlsm), aba PICKING. A importação troca todas as posições do galpão pelas da
          planilha; descrição, estoque e último recebimento vêm do SIG2000. Hoje no sistema: {contagens.map(([g, n]) => `GP ${g}: ${n}`).join(' · ')} posições.
          {(ultimas ?? []).map(
            (u) =>
              ` Importado GP ${u.galpao}: ${u.arquivo || 'sem nome'} (${u.posicoes} posições) em ${new Date(u.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}${u.usuario ? `, por ${u.usuario}` : ''}.`,
          )}
        </p>
        <ImportarPicking atuais={Object.fromEntries(contagens)} />
      </main>
    </>
  );
}
