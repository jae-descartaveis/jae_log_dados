'use client';

import { ArrowRight } from '@carbon/icons-react';
import { useActionState, useEffect, useRef, useState } from 'react';
import { entrar } from '../acoes';
import s from './login.module.css';

const CHAVE = 'jae.lembrarLogin';

/**
 * "Lembrar e-mail e senha" (25/11/2026): a tela de login continua aparecendo, mas já preenchida.
 * O site guarda só o e-mail (localStorage). A senha fica no gerenciador de senhas do navegador
 * (Credential Management API, Chrome/Edge): o site nunca grava senha por conta própria.
 * Nos navegadores sem essa API, o próprio preenchimento automático do navegador cuida da senha.
 */
type Credencial = { id: string; password?: string; type: string };
interface CredenciaisNav {
  get(o: { password: boolean; mediation: string }): Promise<Credencial | null>;
  store(c: unknown): Promise<unknown>;
  preventSilentAccess(): Promise<void>;
}
const credenciais = (): CredenciaisNav | null =>
  typeof window !== 'undefined' && 'PasswordCredential' in window && navigator.credentials ? (navigator.credentials as unknown as CredenciaisNav) : null;

function lerLembrado(): string | null {
  try {
    return localStorage.getItem(CHAVE);
  } catch {
    return null;
  }
}
function gravarLembrado(email: string | null) {
  try {
    if (email) localStorage.setItem(CHAVE, email);
    else localStorage.removeItem(CHAVE);
  } catch {
    /* sem localStorage: segue sem lembrar */
  }
}

export default function Login() {
  const [estado, acao, enviando] = useActionState(entrar, null);
  const [lembrar, setLembrar] = useState(false);
  // Campos controlados: o React não os limpa quando a ação termina, e os valores ficam à mão para guardar.
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const campoSenha = useRef<HTMLInputElement>(null);

  // Ao abrir: com "Lembrar" marcado da última vez, preenche e-mail e (se o navegador tiver guardado) a senha.
  useEffect(() => {
    const lembrado = lerLembrado();
    if (!lembrado) return;
    setLembrar(true);
    setEmail((x) => x || lembrado);
    campoSenha.current?.focus();
    try {
      credenciais()
        ?.get({ password: true, mediation: 'silent' })
        .then((c) => {
          if (c?.type === 'password' && c.password && c.id === lembrado) setSenha((x) => x || c.password!);
        })
        .catch(() => {});
    } catch {
      /* navegador sem suporte: fica só o e-mail */
    }
  }, []);

  // Senha aceita: entra SEMPRE. Guardar/esquecer os dados no navegador é tentado antes, mas nunca segura a entrada
  // (no máximo 1,5 s; erro ou demora do navegador são ignorados).
  useEffect(() => {
    if (!estado || !('ok' in estado)) return;
    let foi = false;
    const seguir = () => {
      if (foi) return;
      foi = true;
      window.location.replace('/inicio');
    };
    const limite = setTimeout(seguir, 1500);
    try {
      const nav = credenciais();
      const e = email.trim();
      let tarefa: Promise<unknown> | null = null;
      if (lembrar && e) {
        gravarLembrado(e);
        if (nav && senha) {
          const Cred = (window as unknown as { PasswordCredential: new (d: { id: string; password: string }) => unknown }).PasswordCredential;
          tarefa = nav.store(new Cred({ id: e, password: senha }));
        }
      } else {
        gravarLembrado(null);
        if (nav) tarefa = nav.preventSilentAccess();
      }
      if (tarefa) tarefa.catch(() => {}).finally(seguir);
      else seguir();
    } catch {
      seguir();
    }
    return () => clearTimeout(limite);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado]);

  const erro = estado && 'erro' in estado ? estado.erro : null;
  const entrando = enviando || !!(estado && 'ok' in estado);

  return (
    <main className={s.fundo}>
      <form action={acao} className={s.caixa}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/logo-provisoria.png" alt="JAE Descartáveis" className={s.logo} />
        <h1 className={s.titulo}>Sistemas de Logística JAE</h1>
        <p className={s.sub}>Acesso restrito. Usuários são criados pelo administrador.</p>

        <label className={s.campo}>
          <span className="rotulo">E-mail</span>
          <input name="email" type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className={s.campo}>
          <span className="rotulo">Senha</span>
          <input ref={campoSenha} name="senha" type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>

        <label className={s.lembrar}>
          <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} />
          Lembrar e-mail e senha neste computador
        </label>

        {erro && <div className={s.erro}>{erro}</div>}

        <button type="submit" className={s.botao} disabled={entrando}>
          {entrando ? 'Entrando...' : 'Entrar'} <ArrowRight size={16} />
        </button>
      </form>
    </main>
  );
}
