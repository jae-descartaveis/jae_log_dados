import { Compare, Dashboard, Logout, Upload, UserAdmin, UserAvatar } from '@carbon/icons-react';
import Link from 'next/link';
import { sair } from '@/app/(auth)/acoes';
import { fmtData } from '@/lib/dados/agregacoes';
import type { Usuario } from '@/lib/supabase/servidor';
import { Notificacoes } from './Notificacoes';
import s from './topo.module.css';

const MarcaAoVivo = () => <span className={s.aoVivo} aria-hidden />;

const NOME_PAPEL = { admin: 'Administrador', operador: 'Operador', leitor: 'Leitor' } as const;

type Secao = 'dashboard' | 'comparativo' | 'aoVivo' | 'importar' | 'usuarios' | 'conta';

/** Barra superior comum a todas as telas logadas (DESIGN.md §6). */
export function Topo({ usuario, ativo, dataPainel }: { usuario: Usuario; ativo: Secao; dataPainel?: string }) {
  const itens: { id: Secao; href: string; rotulo: string; Icone: typeof Dashboard; visivel: boolean }[] = [
    { id: 'dashboard', href: '/dashboard', rotulo: 'Dashboard', Icone: Dashboard, visivel: true },
    { id: 'comparativo', href: '/comparativo', rotulo: 'Comparativo', Icone: Compare, visivel: true },
    { id: 'aoVivo', href: '/ao-vivo', rotulo: 'Ao vivo', Icone: MarcaAoVivo as unknown as typeof Dashboard, visivel: true },
    { id: 'importar', href: '/importar', rotulo: 'Importar', Icone: Upload, visivel: usuario.papel !== 'leitor' },
    { id: 'usuarios', href: '/admin/usuarios', rotulo: 'Usuários', Icone: UserAdmin, visivel: usuario.papel === 'admin' },
  ];
  return (
    <header className={s.topo}>
      <div className={s.marca}>
        <Link href="/dashboard">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marca/logo-provisoria.png" alt="JAE Descartáveis" />
        </Link>
        <div className={s.titulo}>
          Indicadores de Entregas
          {dataPainel && <span className={s.sub}>Data do painel: {fmtData(dataPainel)}</span>}
        </div>
        <nav className={s.nav}>
          {itens
            .filter((i) => i.visivel)
            .map((i) => (
              <Link key={i.id} href={i.href} className={s.link} aria-current={ativo === i.id ? 'page' : undefined}>
                <i.Icone size={16} /> {i.rotulo}
              </Link>
            ))}
        </nav>
      </div>
      <div className={s.dir}>
        <Notificacoes usuarioId={usuario.id} />
        <Link href="/conta" className={s.usuario} aria-current={ativo === 'conta' ? 'page' : undefined} title="Minha conta">
          <UserAvatar size={20} />
          <span className={s.usuarioNome}>
            {usuario.nome}
            <span className={s.sub}>{NOME_PAPEL[usuario.papel]}</span>
          </span>
        </Link>
        <form action={sair}>
          <button type="submit" className={s.sair}>
            <Logout size={16} /> <span className={s.sairTexto}>Sair</span>
          </button>
        </form>
      </div>
    </header>
  );
}
