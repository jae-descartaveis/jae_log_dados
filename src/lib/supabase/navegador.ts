'use client';

import { createBrowserClient } from '@supabase/ssr';

/**
 * Cliente do Supabase no navegador, com a sessão de quem está logado (o RLS vale igual ao servidor).
 * Usado onde o trabalho precisa ficar no navegador, ex.: a extração da base completa do Agendamento,
 * que passa do limite de tamanho de resposta da Vercel se for montada no servidor.
 */
export const supabaseNavegador = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
