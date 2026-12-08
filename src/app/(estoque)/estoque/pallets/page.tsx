import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import s from '@/components/comum/pagina.module.css';
import { usuarioEstoque } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * Mapa de pallets do Estoque (08/12/2026). EM ESPERA desde 08/12/2026 por decisão do usuário: a tela mostra só o
 * aviso. O código continua em components/estoque/MapaPallets.tsx e na rota api/estoque/pallets; para voltar, trocar o
 * aviso por <MapaPallets galpaoInicial={...} /> (ver o histórico do git) e o ícone Locked do Topo por Box.
 */
export default async function PaginaPallets() {
  const usuario = await usuarioEstoque();
  if (!usuario) redirect('/inicio');
  return (
    <>
      <Topo usuario={usuario} ativo="estPallets" sistema="estoque" />
      <main className={s.pagina}>
        <h1 className={s.titulo}>Mapa de pallets</h1>
        <p className={s.sub}>Em espera. Esta tela está guardada por enquanto e volta quando for liberada.</p>
      </main>
    </>
  );
}
