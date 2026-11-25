'use client';

import { ArrowRight } from '@carbon/icons-react';
import { useActionState } from 'react';
import { entrar } from '../acoes';
import s from './login.module.css';

export default function Login() {
  const [erro, acao, enviando] = useActionState(entrar, null);
  return (
    <main className={s.fundo}>
      <form action={acao} className={s.caixa}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/logo-provisoria.png" alt="JAE Descartáveis" className={s.logo} />
        <h1 className={s.titulo}>Sistemas de Logística JAE</h1>
        <p className={s.sub}>Acesso restrito. Usuários são criados pelo administrador.</p>

        <label className={s.campo}>
          <span className="rotulo">E-mail</span>
          <input name="email" type="email" autoComplete="username" required autoFocus />
        </label>
        <label className={s.campo}>
          <span className="rotulo">Senha</span>
          <input name="senha" type="password" autoComplete="current-password" required />
        </label>

        {erro && <div className={s.erro}>{erro}</div>}

        <button type="submit" className={s.botao} disabled={enviando}>
          {enviando ? 'Entrando...' : 'Entrar'} <ArrowRight size={16} />
        </button>
      </form>
    </main>
  );
}
