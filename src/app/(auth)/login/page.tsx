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
  const email = useRef<HTMLInputElement>(null);
  const senha = useRef<HTMLInputElement>(null);
  // Valores do envio: o React limpa os campos do formulário quando a ação termina.
  const enviado = useRef({ email: '', senha: '' });

  // Ao abrir: com "Lembrar" marcado da última vez, preenche e-mail e (se o navegador tiver guardado) a senha.
  useEffect(() => {
    const lembrado = lerLembrado();
    if (!lembrado) return;
    setLembrar(true);
    if (email.current && !email.current.value) email.current.value = lembrado;
    credenciais()
      ?.get({ password: true, mediation: 'silent' })
      .then((c) => {
        if (c?.type === 'password' && c.password && c.id === lembrado && senha.current) senha.current.value = c.password;
      })
      .catch(() => {});
    senha.current?.focus();
  }, []);

  // Senha aceita: guarda (ou esquece) os dados e entra.
  useEffect(() => {
    if (!estado || !('ok' in estado)) return;
    const { email: e, senha: p } = enviado.current;
    const nav = credenciais();
    const seguir = () => window.location.replace('/inicio');
    if (lembrar) {
      gravarLembrado(e);
      if (!nav) return seguir();
      const Cred = (window as unknown as { PasswordCredential: new (d: { id: string; password: string }) => unknown }).PasswordCredential;
      nav.store(new Cred({ id: e, password: p })).catch(() => {}).finally(seguir);
    } else {
      gravarLembrado(null);
      if (!nav) return seguir();
      nav.preventSilentAccess().catch(() => {}).finally(seguir);
    }
  }, [estado, lembrar]);

  const erro = estado && 'erro' in estado ? estado.erro : null;
  const entrando = enviando || !!(estado && 'ok' in estado);

  return (
    <main className={s.fundo}>
      <form
        action={acao}
        className={s.caixa}
        onSubmit={() => {
          enviado.current = { email: email.current?.value.trim() ?? '', senha: senha.current?.value ?? '' };
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/logo-provisoria.png" alt="JAE Descartáveis" className={s.logo} />
        <h1 className={s.titulo}>Sistemas de Logística JAE</h1>
        <p className={s.sub}>Acesso restrito. Usuários são criados pelo administrador.</p>

        <label className={s.campo}>
          <span className="rotulo">E-mail</span>
          <input ref={email} name="email" type="email" autoComplete="username" required autoFocus />
        </label>
        <label className={s.campo}>
          <span className="rotulo">Senha</span>
          <input ref={senha} name="senha" type="password" autoComplete="current-password" required />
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
