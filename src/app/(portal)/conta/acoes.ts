'use server';

import { supabaseServidor, usuarioPortal } from '@/lib/supabase/servidor';

export type RespostaSenha = { ok: boolean; mensagem: string } | null;

export async function trocarSenha(_: RespostaSenha, form: FormData): Promise<RespostaSenha> {
  // Qualquer perfil ativo troca a própria senha (antes só quem tinha o Monitoramento).
  const u = await usuarioPortal();
  if (!u) return { ok: false, mensagem: 'Sessão expirada. Entre novamente.' };
  const atual = String(form.get('atual') ?? '');
  const nova = String(form.get('nova') ?? '');
  const repetir = String(form.get('repetir') ?? '');
  if (nova.length < 8) return { ok: false, mensagem: 'A nova senha precisa ter pelo menos 8 caracteres.' };
  if (nova !== repetir) return { ok: false, mensagem: 'A confirmação não confere com a nova senha.' };
  if (nova === atual) return { ok: false, mensagem: 'A nova senha precisa ser diferente da atual.' };

  const sb = await supabaseServidor();
  const { error: e1 } = await sb.auth.signInWithPassword({ email: u.email, password: atual });
  if (e1) return { ok: false, mensagem: 'Senha atual incorreta.' };
  const { error } = await sb.auth.updateUser({ password: nova });
  if (error) return { ok: false, mensagem: error.message };
  return { ok: true, mensagem: 'Senha alterada.' };
}
