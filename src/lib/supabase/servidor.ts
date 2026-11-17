import 'server-only';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

/** Cliente do Supabase com a sessão do usuário logado: o RLS do banco vale em todas as consultas. */
export async function supabaseServidor() {
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (lista: { name: string; value: string; options: CookieOptions }[]) => {
        try {
          lista.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          /* chamado de Server Component: o middleware renova a sessão */
        }
      },
    },
  });
}

/**
 * Cliente com a chave SECRETA: ignora o RLS e acessa a administração de usuários.
 * Só pode ser usado DEPOIS de confirmar que o usuário logado é admin (ver exigirAdmin).
 */
export function supabaseAdmin() {
  return createClient(SUPABASE_URL, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Garante que quem chama é admin ativo; caso contrário lança erro. */
export async function exigirAdmin(): Promise<Usuario> {
  const u = await usuarioAtual();
  if (!u || u.papel !== 'admin') throw new Error('Apenas administradores podem fazer isso.');
  return u;
}

export type Papel = 'admin' | 'operador' | 'leitor';
export interface Usuario {
  id: string;
  email: string;
  nome: string;
  papel: Papel;
}

/** Usuário logado + perfil. null se não logado ou sem perfil ativo. */
export async function usuarioAtual(): Promise<Usuario | null> {
  const sb = await supabaseServidor();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return null;
  const { data: perfil } = await sb.from('perfis').select('nome, papel, ativo').eq('id', auth.user.id).maybeSingle();
  if (!perfil || !perfil.ativo) return null;
  return { id: auth.user.id, email: auth.user.email ?? '', nome: perfil.nome, papel: perfil.papel as Papel };
}
