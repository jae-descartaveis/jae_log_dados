import { ArrowLeft } from '@carbon/icons-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { usuarioAtual } from '@/lib/supabase/servidor';
import { Importador } from './Importador';
import s from './importar.module.css';

export const dynamic = 'force-dynamic';

export default async function PaginaImportar() {
  const usuario = await usuarioAtual();
  if (!usuario) redirect('/sem-acesso');
  if (usuario.papel === 'leitor') redirect('/dashboard');
  return (
    <main className={s.pagina}>
      <Link href="/dashboard" className={s.voltar}>
        <ArrowLeft size={16} /> Voltar ao dashboard
      </Link>
      <h1 className={s.titulo}>Importar planilha</h1>
      <p className={s.sub}>
        Planilha &quot;Dashboard de Entregas JAE&quot; (.xlsx). São lidas as abas BASE_DIARIA, BASE DEV-REENT e MOTIVOS RETORNOS. Registros que já
        existem (mesma data + ID, ou mesma data + NF) são atualizados; nada é duplicado.
      </p>
      <Importador />
    </main>
  );
}
