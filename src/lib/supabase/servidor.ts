import 'server-only';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { opcoesDeSessao } from './cookies';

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
          lista.forEach(({ name, value, options }) => store.set(name, value, opcoesDeSessao(options)));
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

/** Garante que quem chama gerencia usuários (administrador ativo); caso contrário lança erro. */
export async function exigirAdmin(): Promise<UsuarioPortal> {
  const u = await usuarioPortal();
  if (!u || !u.administrador) throw new Error('Apenas administradores podem fazer isso.');
  return u;
}

export type Papel = 'admin' | 'operador' | 'leitor';
export type Sistema = 'monitoramento' | 'agendamento';

/** Usuário logado com perfil ativo, independente do sistema. */
export interface UsuarioPortal {
  id: string;
  email: string;
  nome: string;
  /** Gerencia usuários (aba fora dos sistemas). */
  administrador: boolean;
  /** Papel em cada sistema; null = sem acesso. */
  papeis: Record<Sistema, Papel | null>;
}

/** Usuário dentro do Monitoramento: `papel` é o papel dele nesse sistema. */
export interface Usuario extends UsuarioPortal {
  papel: Papel;
}

/** Usuário logado + perfil. null se não logado ou sem perfil ativo. */
export async function usuarioPortal(): Promise<UsuarioPortal | null> {
  const sb = await supabaseServidor();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return null;
  const { data: perfil } = await sb
    .from('perfis')
    .select('nome, papel, ativo, administrador, acesso_monitoramento, papel_agendamento')
    .eq('id', auth.user.id)
    .maybeSingle();
  if (!perfil || !perfil.ativo) return null;
  return {
    id: auth.user.id,
    email: auth.user.email ?? '',
    nome: perfil.nome,
    administrador: perfil.administrador === true,
    papeis: {
      monitoramento: perfil.acesso_monitoramento ? (perfil.papel as Papel) : null,
      agendamento: (perfil.papel_agendamento as Papel | null) ?? null,
    },
  };
}

/** Usuário com acesso ao Monitoramento. null se não logado, sem perfil ativo ou sem acesso a esse sistema. */
export async function usuarioAtual(): Promise<Usuario | null> {
  const u = await usuarioPortal();
  if (!u || !u.papeis.monitoramento) return null;
  return { ...u, papel: u.papeis.monitoramento };
}

/** Usuário com acesso ao Agendamento (papel = papel nesse sistema). */
export async function usuarioAgendamento(): Promise<Usuario | null> {
  const u = await usuarioPortal();
  if (!u || !u.papeis.agendamento) return null;
  return { ...u, papel: u.papeis.agendamento };
}
