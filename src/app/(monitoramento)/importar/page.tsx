import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { usuarioAtual } from '@/lib/supabase/servidor';
import { Importador } from './Importador';
import s from './importar.module.css';

export const dynamic = 'force-dynamic';

export default async function PaginaImportar() {
  const usuario = await usuarioAtual();
  if (!usuario) redirect('/sem-acesso');
  if (usuario.papel === 'leitor') redirect('/dashboard');
  return (
    <>
      <Topo usuario={usuario} ativo="importar" />
      <main className={s.pagina}>
        <h1 className={s.titulo}>Importar planilha</h1>
        <p className={s.sub}>
          Planilha &quot;Dashboard de Entregas JAE&quot; (.xlsx). São lidas as abas BASE_DIARIA, BASE DEV-REENT e MOTIVOS RETORNOS. Registros que já
          existem (mesma data + ID, ou mesma data + NF + motivo) são atualizados; nada é duplicado.
        </p>
        <Importador />
      </main>
    </>
  );
}
