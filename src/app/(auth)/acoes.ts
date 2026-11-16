'use server';

import { redirect } from 'next/navigation';
import { supabaseServidor } from '@/lib/supabase/servidor';

export async function entrar(_: string | null, form: FormData): Promise<string | null> {
  const email = String(form.get('email') ?? '').trim();
  const senha = String(form.get('senha') ?? '');
  if (!email || !senha) return 'Informe e-mail e senha.';
  const sb = await supabaseServidor();
  const { error } = await sb.auth.signInWithPassword({ email, password: senha });
  if (error) return 'E-mail ou senha incorretos.';
  redirect('/dashboard');
}

export async function sair() {
  const sb = await supabaseServidor();
  await sb.auth.signOut();
  redirect('/login');
}
