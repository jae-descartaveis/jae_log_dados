'use server';

import { randomInt } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { exigirAdmin, supabaseAdmin, type Papel } from '@/lib/supabase/servidor';

export type Resposta = { ok: true; mensagem: string; senha?: string } | { ok: false; erro: string };

const PAPEIS: Papel[] = ['admin', 'operador', 'leitor'];
const CARACTERES = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/** Senha provisória de 12 caracteres, sem letras ambíguas (0/O, 1/l/I). */
function senhaProvisoria() {
  return Array.from({ length: 12 }, () => CARACTERES[randomInt(CARACTERES.length)]).join('');
}

/** Papel num sistema; vazio = sem acesso a ele. */
function lerPapel(v: FormDataEntryValue | null): Papel | null {
  return PAPEIS.includes(v as Papel) ? (v as Papel) : null;
}

/** Campos de acesso do formulário → colunas de perfis (ver migração 0018). */
function lerAcessos(form: FormData) {
  const monitoramento = lerPapel(form.get('monitoramento'));
  const agendamento = lerPapel(form.get('agendamento'));
  return {
    // perfis.papel é obrigatório: sem acesso ao Monitoramento ele fica como leitor e acesso_monitoramento = false.
    papel: monitoramento ?? 'leitor',
    acesso_monitoramento: monitoramento !== null,
    papel_agendamento: agendamento,
    administrador: form.get('administrador') === 'on',
  };
}

const falha = (e: unknown): Resposta => ({ ok: false, erro: e instanceof Error ? e.message : 'Erro inesperado.' });

export async function criarUsuario(_: Resposta | null, form: FormData): Promise<Resposta> {
  try {
    await exigirAdmin();
    const nome = String(form.get('nome') ?? '').trim();
    const email = String(form.get('email') ?? '').trim().toLowerCase();
    const acessos = lerAcessos(form);
    if (nome.length < 2) return { ok: false, erro: 'Informe o nome.' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, erro: 'E-mail inválido.' };

    const adm = supabaseAdmin();
    const senha = senhaProvisoria();
    const { data, error } = await adm.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome } });
    if (error) return { ok: false, erro: /already|registered|exists/i.test(error.message) ? 'Já existe um usuário com esse e-mail.' : error.message };

    const { error: ep } = await adm.from('perfis').insert({ id: data.user.id, nome, ativo: true, ...acessos });
    if (ep) {
      await adm.auth.admin.deleteUser(data.user.id); // desfaz para não deixar conta sem perfil
      return { ok: false, erro: `Erro ao criar o perfil: ${ep.message}` };
    }
    revalidatePath('/admin/usuarios');
    return { ok: true, mensagem: `Usuário ${email} criado.`, senha };
  } catch (e) {
    return falha(e);
  }
}

export async function atualizarUsuario(_: Resposta | null, form: FormData): Promise<Resposta> {
  try {
    const eu = await exigirAdmin();
    const id = String(form.get('id') ?? '');
    const nome = String(form.get('nome') ?? '').trim();
    const acessos = lerAcessos(form);
    const ativo = form.get('ativo') === 'on';
    if (!id || nome.length < 2) return { ok: false, erro: 'Dados incompletos.' };
    if (id === eu.id && (!acessos.administrador || !ativo)) {
      return { ok: false, erro: 'Você não pode remover o próprio acesso de administrador. Peça a outro admin.' };
    }
    // upsert: também serve para "liberar acesso" de quem tem conta mas não tem perfil
    const { error } = await supabaseAdmin().from('perfis').upsert({ id, nome, ativo, ...acessos });
    if (error) return { ok: false, erro: error.message };
    revalidatePath('/admin/usuarios');
    return { ok: true, mensagem: 'Alterações salvas.' };
  } catch (e) {
    return falha(e);
  }
}

/** Troca o papel de um usuário num sistema direto pela lista (null = sem acesso, exibido como "-"). */
export async function alterarPapel(id: string, sistema: 'monitoramento' | 'agendamento', papel: Papel | null): Promise<Resposta> {
  try {
    await exigirAdmin();
    if (!id) return { ok: false, erro: 'Usuário não informado.' };
    if (papel !== null && !PAPEIS.includes(papel)) return { ok: false, erro: 'Permissão inválida.' };
    // Mesmo mapeamento de lerAcessos: sem Monitoramento, perfis.papel fica como leitor e acesso_monitoramento = false.
    const campos = sistema === 'monitoramento' ? { papel: papel ?? 'leitor', acesso_monitoramento: papel !== null } : { papel_agendamento: papel };
    const { error } = await supabaseAdmin().from('perfis').update(campos).eq('id', id);
    if (error) return { ok: false, erro: error.message };
    revalidatePath('/admin/usuarios');
    return { ok: true, mensagem: 'Permissão alterada.' };
  } catch (e) {
    return falha(e);
  }
}

export async function gerarNovaSenha(_: Resposta | null, form: FormData): Promise<Resposta> {
  try {
    await exigirAdmin();
    const id = String(form.get('id') ?? '');
    if (!id) return { ok: false, erro: 'Usuário não informado.' };
    const senha = senhaProvisoria();
    const { error } = await supabaseAdmin().auth.admin.updateUserById(id, { password: senha });
    if (error) return { ok: false, erro: error.message };
    return { ok: true, mensagem: 'Nova senha provisória gerada.', senha };
  } catch (e) {
    return falha(e);
  }
}
