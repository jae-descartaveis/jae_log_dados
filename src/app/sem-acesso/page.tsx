import { Logout } from '@carbon/icons-react';
import { sair } from '@/app/(auth)/acoes';
import s from '@/app/(auth)/login/login.module.css';

export default function SemAcesso() {
  return (
    <main className={s.fundo}>
      <form action={sair} className={s.caixa}>
        <h1 className={s.titulo}>Acesso não liberado</h1>
        <p style={{ fontSize: 14 }}>
          Seu usuário entrou, mas ainda não tem um perfil ativo no sistema. Peça ao administrador para liberar o acesso.
        </p>
        <button type="submit" className={s.botao}>
          <Logout size={16} /> Sair
        </button>
      </form>
    </main>
  );
}
