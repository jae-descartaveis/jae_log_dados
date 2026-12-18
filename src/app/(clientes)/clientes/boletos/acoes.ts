'use server';

import { revalidatePath } from 'next/cache';
import { atualizarCarteira, boletosDoCliente, emailsDoCliente, enviarEmail, montarEmail, type ClienteCarteira } from '@/lib/clientes/boletos';
import { clienteNoSig } from '@/lib/clientes/consultas';
import { sessaoSig } from '@/lib/comum/sig2000';
import { supabaseAdmin, usuarioPortal } from '@/lib/supabase/servidor';
import type { Resposta } from '../acoes';

/** Aba Boletos (0082): quem tem acesso ao Cadastro de Clientes, menos vendedor (e o administrador do portal). */
async function exigirAcesso() {
  const u = await usuarioPortal();
  const papel = u?.papeis.clientes;
  if (!u || !(papel === 'admin' || papel === 'leitor' || u.administrador)) return null;
  return u;
}

export interface Envio {
  em: string;
  email: string;
  total: number;
  qtd: number;
  situacao: string;
  erro: string;
  por: string;
}

export type RespostaCliente = { ok: true; cliente: ClienteCarteira; envios: Envio[] } | { ok: false; erro: string };

async function envios(codigo: number): Promise<Envio[]> {
  const sb = supabaseAdmin();
  const { data } = await sb.from('cli_boleto_envios').select('enviado_em, email, total, titulos, situacao, erro, enviado_por').eq('cliente_sig', codigo).order('enviado_em', { ascending: false }).limit(10);
  const ids = [...new Set((data ?? []).map((e) => String(e.enviado_por ?? '')).filter(Boolean))];
  const nomes = new Map<string, string>();
  if (ids.length) for (const p of (await sb.from('perfis').select('id, nome').in('id', ids)).data ?? []) nomes.set(String(p.id), String(p.nome));
  return (data ?? []).map((e) => ({
    em: String(e.enviado_em),
    email: String(e.email),
    total: Number(e.total) || 0,
    qtd: Array.isArray(e.titulos) ? e.titulos.length : 0,
    situacao: String(e.situacao),
    erro: String(e.erro ?? ''),
    por: nomes.get(String(e.enviado_por ?? '')) ?? '',
  }));
}

/** Busca por código do SIG ou CNPJ. */
export async function buscarCliente(termo: string): Promise<RespostaCliente> {
  try {
    if (!(await exigirAcesso())) return { ok: false, erro: 'Sem acesso à aba Boletos.' };
    const so = termo.replace(/\D/g, '');
    let codigo = 0;
    if (so.length === 14 || so.length === 11) {
      const c = await clienteNoSig(so, await sessaoSig({ todasEmpresas: true }));
      if (!c) return { ok: false, erro: 'Esse CNPJ não está cadastrado no SIG.' };
      codigo = Number(c.codigo);
    } else if (so.length >= 1 && so.length <= 7) codigo = Number(so);
    else return { ok: false, erro: 'Digite o código do cliente no SIG ou o CNPJ.' };
    const cliente = await boletosDoCliente(codigo);
    if (!cliente) return { ok: false, erro: `Cliente ${codigo}: nenhum boleto em aberto no SIG.` };
    return { ok: true, cliente, envios: await envios(codigo) };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Erro inesperado.' };
  }
}

export async function previaEmail(codigo: number, documentos: string[], mensagem: string): Promise<{ ok: true; assunto: string; html: string; para: string[] } | { ok: false; erro: string }> {
  try {
    if (!(await exigirAcesso())) return { ok: false, erro: 'Sem acesso à aba Boletos.' };
    const c = await boletosDoCliente(codigo);
    if (!c) return { ok: false, erro: 'Nenhum boleto em aberto.' };
    const titulos = c.titulos.filter((t) => documentos.includes(`${t.banco}-${t.documento}-${t.parcela}`));
    if (!titulos.length) return { ok: false, erro: 'Marque pelo menos um boleto.' };
    return { ok: true, ...montarEmail(c, titulos, mensagem), para: emailsDoCliente(c.email) };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Erro inesperado.' };
  }
}

/** Envia ao e-mail do cadastro do SIG os boletos marcados. Relê no SIG na hora (não manda título já pago). */
export async function enviarBoletos(codigo: number, documentos: string[], mensagem: string): Promise<Resposta> {
  const u = await exigirAcesso();
  if (!u) return { ok: false, erro: 'Sem acesso à aba Boletos.' };
  const sb = supabaseAdmin();
  let c: ClienteCarteira | null = null;
  try {
    c = await boletosDoCliente(codigo);
    if (!c) return { ok: false, erro: 'Nenhum boleto em aberto (pode ter sido pago agora).' };
    const titulos = c.titulos.filter((t) => documentos.includes(`${t.banco}-${t.documento}-${t.parcela}`));
    if (!titulos.length) return { ok: false, erro: 'Marque pelo menos um boleto.' };
    const para = emailsDoCliente(c.email);
    if (!para.length) return { ok: false, erro: 'O cliente não tem e-mail válido no cadastro do SIG.' };
    const { assunto, html } = montarEmail(c, titulos, mensagem);
    const registro = { cliente_sig: codigo, razao: c.razao, email: para.join(', '), titulos, total: Math.round(titulos.reduce((s, t) => s + t.saldo, 0) * 100) / 100, enviado_por: u.id };
    try {
      await enviarEmail(para, assunto, html);
    } catch (e) {
      const erro = e instanceof Error ? e.message : String(e);
      await sb.from('cli_boleto_envios').insert({ ...registro, situacao: 'erro', erro });
      return { ok: false, erro };
    }
    await sb.from('cli_boleto_envios').insert(registro);
    revalidatePath('/clientes/boletos');
    return { ok: true, mensagem: `Enviado para ${para.join(', ')} (${titulos.length} boleto${titulos.length > 1 ? 's' : ''}).` };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Erro inesperado.' };
  }
}

export async function salvarDiasLembrete(dias: number): Promise<Resposta> {
  const u = await exigirAcesso();
  if (!u || !(u.papeis.clientes === 'admin' || u.administrador)) return { ok: false, erro: 'Só o perfil Cadastro muda o lembrete.' };
  if (!Number.isInteger(dias) || dias < 0 || dias > 60) return { ok: false, erro: 'Lembrete: de 0 a 60 dias.' };
  const { error } = await supabaseAdmin().from('cli_config').upsert({ chave: 'boletos_dias_lembrete', valor: String(dias) }, { onConflict: 'chave' });
  if (error) return { ok: false, erro: error.message };
  revalidatePath('/clientes/boletos');
  return { ok: true, mensagem: 'Lembrete salvo.' };
}

/** Botão "Atualizar agora": relê todos os boletos em aberto no SIG (pode levar alguns minutos). */
export async function atualizarLista(): Promise<Resposta> {
  try {
    if (!(await exigirAcesso())) return { ok: false, erro: 'Sem acesso à aba Boletos.' };
    const r = await atualizarCarteira(supabaseAdmin());
    revalidatePath('/clientes/boletos');
    return { ok: true, mensagem: `Lista atualizada: ${r.clientes} cliente(s).` };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Erro inesperado.' };
  }
}
