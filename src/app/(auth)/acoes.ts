'use server';

import { redirect } from 'next/navigation';
import { supabaseServidor } from '@/lib/supabase/servidor';

export type ResultadoLogin = { erro: string } | { ok: true } | null;

/**
 * Não redireciona daqui: a tela de login, ao receber ok, guarda os dados (se "Lembrar" estiver marcado)
 * só depois de a senha ter sido aceita, e então vai para /inicio.
 */
export async function entrar(_: ResultadoLogin, form: FormData): Promise<ResultadoLogin> {
  const email = String(form.get('email') ?? '').trim();
  const senha = String(form.get('senha') ?? '');
  if (!email || !senha) return { erro: 'Informe e-mail e senha.' };
  const sb = await supabaseServidor();
  const { error } = await sb.auth.signInWithPassword({ email, password: senha });
  if (error) return { erro: 'E-mail ou senha incorretos.' };
  return { ok: true };
}

/**
 * Sair: encerra só a sessão DESTE navegador (scope local). A mesma conta pode estar aberta em vários
 * aparelhos ao mesmo tempo (26/11/2026); sair num não derruba os outros.
 */
export async function sair() {
  const sb = await supabaseServidor();
  await sb.auth.signOut({ scope: 'local' });
  redirect('/login');
}

/**
 * Guia aberta sem sessão de guia (a anterior foi fechada): encerra só a sessão deste navegador
 * (scope local), sem derrubar o login em outros computadores.
 */
export async function encerrarSessaoDaAba() {
  const sb = await supabaseServidor();
  await sb.auth.signOut({ scope: 'local' });
}
