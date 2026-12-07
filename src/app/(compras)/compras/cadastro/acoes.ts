'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { gravarCadastro, validarLinhas } from '@/lib/compras/cadastro';
import { supabaseAdmin, usuarioCompras } from '@/lib/supabase/servidor';

export type RespostaCadastro = { ok: true; itens: number; grupos: number } | { ok: false; erro: string };

/** Grava o cadastro lido no navegador (só operador e administrador do Compras). Troca o cadastro inteiro. */
export async function salvarCadastro(linhas: unknown, arquivo: string): Promise<RespostaCadastro> {
  const usuario = await usuarioCompras();
  if (!usuario || usuario.papel === 'leitor') return { ok: false, erro: 'Só o operador ou o administrador do Compras importa o cadastro.' };
  try {
    const r = await gravarCadastro(supabaseAdmin(), validarLinhas(linhas), { arquivo: String(arquivo).slice(0, 200), usuario: usuario.nome });
    revalidateTag('compras');
    revalidatePath('/compras');
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Erro ao gravar o cadastro.' };
  }
}
