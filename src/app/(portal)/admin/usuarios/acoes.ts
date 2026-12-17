'use server';

import { revalidatePath } from 'next/cache';
import { lerSetor } from '@/lib/comum/setores';
import { exigirAdmin, supabaseAdmin, type Papel } from '@/lib/supabase/servidor';

export type Resposta = { ok: true; mensagem: string } | { ok: false; erro: string };

const PAPEIS: Papel[] = ['admin', 'operador', 'leitor'];

/** Papel no Agendamento como aparece na tela: 'fiscal' = Operador + Fiscal (assina o Relatório de Movimentação, 04/12/2026). */
export type PapelAgendamento = Papel | 'fiscal';

/** Papel do Agendamento da tela → colunas de perfis (Operador + Fiscal = operador com fiscal_agendamento, migração 0033). */
function colunasAgendamento(p: PapelAgendamento | null) {
  return { papel_agendamento: p === 'fiscal' ? 'operador' : p, fiscal_agendamento: p === 'fiscal' };
}
function lerPapelAgendamento(v: FormDataEntryValue | null): PapelAgendamento | null {
  return v === 'fiscal' ? 'fiscal' : lerPapel(v);
}

/**
 * Senha escolhida pelo administrador (26/11/2026: não há mais senha provisória de primeiro acesso).
 * Mesma regra da troca em Minha conta: pelo menos 8 caracteres, digitada duas vezes igual.
 */
function lerSenha(form: FormData): { senha: string } | { erro: string } {
  const senha = String(form.get('senha') ?? '');
  const confirmar = String(form.get('confirmar') ?? '');
  if (senha.length < 8) return { erro: 'A senha precisa ter pelo menos 8 caracteres.' };
  if (senha !== confirmar) return { erro: 'A confirmação não confere com a senha.' };
  return { senha };
}

/** Papel num sistema; vazio = sem acesso a ele. */
function lerPapel(v: FormDataEntryValue | null): Papel | null {
  return PAPEIS.includes(v as Papel) ? (v as Papel) : null;
}

/** Campos de acesso do formulário → colunas de perfis (ver migração 0018). */
function lerAcessos(form: FormData) {
  const monitoramento = lerPapel(form.get('monitoramento'));
  const agendamento = lerPapelAgendamento(form.get('agendamento'));
  const compras = lerPapel(form.get('compras'));
  const estoque = lerPapel(form.get('estoque'));
  const fiscal = lerPapel(form.get('fiscal'));
  const clientes = lerPapel(form.get('clientes'));
  const vendas = lerPapel(form.get('vendas'));
  const bi = lerPapel(form.get('bi'));
  return {
    // perfis.papel é obrigatório: sem acesso ao Monitoramento ele fica como leitor e acesso_monitoramento = false.
    papel: monitoramento ?? 'leitor',
    acesso_monitoramento: monitoramento !== null,
    ...colunasAgendamento(agendamento),
    papel_compras: compras,
    papel_estoque: estoque,
    papel_fiscal: fiscal,
    papel_clientes: clientes,
    papel_vendas: vendas,
    vendas_visao: lerVisao(form.get('vendas_visao')),
    papel_bi: bi && 'leitor', // só consulta
    setor: lerSetor(form.get('setor')),
    administrador: form.get('administrador') === 'on',
  };
}

/** Visão no Vendas (11/12/2026): 'todas', 'gerencia:<nome>' ou 'supervisao:<nome>'; outra coisa = nenhuma tela. */
function lerVisao(v: FormDataEntryValue | null): string | null {
  const s = String(v ?? '').trim();
  return s === 'todas' || /^(gerencia|supervisao):.{1,80}$/.test(s) ? s : null;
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

    const s = lerSenha(form);
    if ('erro' in s) return { ok: false, erro: s.erro };
    const senha = s.senha;
    const adm = supabaseAdmin();
    const { data, error } = await adm.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome } });
    if (error) return { ok: false, erro: /already|registered|exists/i.test(error.message) ? 'Já existe um usuário com esse e-mail.' : error.message };

    const { error: ep } = await adm.from('perfis').insert({ id: data.user.id, nome, ativo: true, ...acessos });
    if (ep) {
      await adm.auth.admin.deleteUser(data.user.id); // desfaz para não deixar conta sem perfil
      return { ok: false, erro: `Erro ao criar o perfil: ${ep.message}` };
    }
    revalidatePath('/admin/usuarios');
    return { ok: true, mensagem: `Usuário ${email} criado com a senha definida. Passe a senha à pessoa por um canal privado.` };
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
export async function alterarPapel(id: string, sistema: 'monitoramento' | 'agendamento' | 'compras' | 'estoque' | 'fiscal' | 'clientes' | 'vendas' | 'bi', papel: PapelAgendamento | null): Promise<Resposta> {
  try {
    await exigirAdmin();
    if (!id) return { ok: false, erro: 'Usuário não informado.' };
    if (papel !== null && !(PAPEIS as string[]).includes(papel) && !(papel === 'fiscal' && sistema === 'agendamento')) return { ok: false, erro: 'Permissão inválida.' };
    // Mesmo mapeamento de lerAcessos: sem Monitoramento, perfis.papel fica como leitor e acesso_monitoramento = false.
    const campos =
      sistema === 'monitoramento'
        ? { papel: (papel as Papel | null) ?? 'leitor', acesso_monitoramento: papel !== null }
        : sistema === 'compras'
          ? { papel_compras: papel as Papel | null }
          : sistema === 'estoque'
            ? { papel_estoque: papel as Papel | null }
            : sistema === 'fiscal'
              ? { papel_fiscal: papel as Papel | null }
            : sistema === 'clientes'
              ? { papel_clientes: papel as Papel | null }
            : sistema === 'vendas'
              ? { papel_vendas: papel as Papel | null }
            : sistema === 'bi'
              ? { papel_bi: papel && 'leitor' }
          : colunasAgendamento(papel);
    const { error } = await supabaseAdmin().from('perfis').update(campos).eq('id', id);
    if (error) return { ok: false, erro: error.message };
    revalidatePath('/admin/usuarios');
    return { ok: true, mensagem: 'Permissão alterada.' };
  } catch (e) {
    return falha(e);
  }
}

/** Troca a visão no Vendas direto pela lista (null = nenhuma tela). */
export async function alterarVisaoVendas(id: string, visao: string | null): Promise<Resposta> {
  try {
    await exigirAdmin();
    if (!id) return { ok: false, erro: 'Usuário não informado.' };
    const v = visao === null ? null : lerVisao(visao);
    if (visao !== null && v === null) return { ok: false, erro: 'Visão inválida.' };
    const { error } = await supabaseAdmin().from('perfis').update({ vendas_visao: v }).eq('id', id);
    if (error) return { ok: false, erro: error.message };
    revalidatePath('/admin/usuarios');
    return { ok: true, mensagem: 'Visão alterada.' };
  } catch (e) {
    return falha(e);
  }
}

/** Setor de origem da conta, trocado na própria linha da lista (16/12/2026). */
export async function alterarSetor(id: string, setor: string | null): Promise<Resposta> {
  try {
    await exigirAdmin();
    if (!id) return { ok: false, erro: 'Usuário não informado.' };
    const v = setor === null ? null : lerSetor(setor);
    if (setor !== null && v === null) return { ok: false, erro: 'Setor inválido.' };
    const { error } = await supabaseAdmin().from('perfis').update({ setor: v }).eq('id', id);
    if (error) return { ok: false, erro: error.message };
    revalidatePath('/admin/usuarios');
    return { ok: true, mensagem: 'Setor alterado.' };
  } catch (e) {
    return falha(e);
  }
}

/** Administrador define uma nova senha para o usuário; a anterior deixa de funcionar na hora. */
export async function definirSenha(_: Resposta | null, form: FormData): Promise<Resposta> {
  try {
    await exigirAdmin();
    const id = String(form.get('id') ?? '');
    if (!id) return { ok: false, erro: 'Usuário não informado.' };
    const s = lerSenha(form);
    if ('erro' in s) return { ok: false, erro: s.erro };
    const { error } = await supabaseAdmin().auth.admin.updateUserById(id, { password: s.senha });
    if (error) return { ok: false, erro: error.message };
    return { ok: true, mensagem: 'Nova senha definida. Passe à pessoa por um canal privado.' };
  } catch (e) {
    return falha(e);
  }
}
