import { Apps, Logout } from '@carbon/icons-react';
import Link from 'next/link';
import { sair } from '@/app/(auth)/acoes';
import s from '@/app/(auth)/login/login.module.css';

export default function SemAcesso() {
  return (
    <main className={s.fundo}>
      <form action={sair} className={s.caixa}>
        <h1 className={s.titulo}>Acesso não liberado</h1>
        <p style={{ fontSize: 14 }}>
          Seu usuário não tem perfil ativo ou não tem acesso a este sistema. Peça ao administrador para liberar o acesso.
        </p>
        <Link href="/inicio" style={{ fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Apps size={16} /> Voltar para a escolha de sistema
        </Link>
        <button type="submit" className={s.botao}>
          <Logout size={16} /> Sair
        </button>
      </form>
    </main>
  );
}
