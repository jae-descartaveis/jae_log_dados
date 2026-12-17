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
export type Sistema = 'monitoramento' | 'agendamento' | 'compras' | 'estoque' | 'fiscal' | 'clientes' | 'vendas' | 'bi';

/** Usuário logado com perfil ativo, independente do sistema. */
export interface UsuarioPortal {
  id: string;
  email: string;
  nome: string;
  /** Gerencia usuários (aba fora dos sistemas). */
  administrador: boolean;
  /** Agendamento: Operador + Fiscal (assina o Relatório de Movimentação, 04/12/2026). */
  fiscalAgendamento: boolean;
  /** Papel em cada sistema; null = sem acesso. */
  papeis: Record<Sistema, Papel | null>;
  /**
   * Vendas (11/12/2026): o que a pessoa enxerga. 'todas' = todas as telas; 'gerencia:<nome>' ou 'supervisao:<nome>' =
   * só a própria tela; null = nenhuma. Administrador do Vendas e administrador de usuários veem sempre tudo
   * (ver lib/vendas/visao.ts).
   */
  visaoVendas: string | null;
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
  const colunas = 'nome, papel, ativo, administrador, acesso_monitoramento, papel_agendamento';
  const ler = (cols: string) => sb.from('perfis').select(cols).eq('id', auth.user!.id).maybeSingle();
  let { data, error } = await ler(`${colunas}, fiscal_agendamento, papel_compras, papel_estoque, papel_fiscal, papel_clientes, papel_vendas, vendas_visao, papel_bi`);
  // Banco ainda sem a migração 0079 (BI Vendas): segue sem a coluna.
  if (error && /papel_bi/.test(error.message)) ({ data, error } = await ler(`${colunas}, fiscal_agendamento, papel_compras, papel_estoque, papel_fiscal, papel_clientes, papel_vendas, vendas_visao`));
  // Banco ainda sem a migração 0057 (Vendas): segue sem as colunas.
  if (error && /papel_vendas|vendas_visao/.test(error.message)) ({ data, error } = await ler(`${colunas}, fiscal_agendamento, papel_compras, papel_estoque, papel_fiscal, papel_clientes`));
  // Banco ainda sem a migração 0054 (Cadastro de Clientes): segue sem a coluna.
  if (error && /papel_clientes/.test(error.message)) ({ data, error } = await ler(`${colunas}, fiscal_agendamento, papel_compras, papel_estoque, papel_fiscal`));
  // Banco ainda sem a migração 0049 (Fiscal): segue sem a coluna.
  if (error && /papel_fiscal/.test(error.message)) ({ data, error } = await ler(`${colunas}, fiscal_agendamento, papel_compras, papel_estoque`));
  // Banco ainda sem a migração 0043 (Estoque), 0034 (Compras) ou 0033 (Fiscal): segue sem a coluna nova em vez de tirar o acesso de todo mundo.
  if (error && /papel_estoque/.test(error.message)) ({ data, error } = await ler(`${colunas}, fiscal_agendamento, papel_compras`));
  if (error && /papel_compras/.test(error.message)) ({ data, error } = await ler(`${colunas}, fiscal_agendamento`));
  if (error && /fiscal_agendamento/.test(error.message)) ({ data, error } = await ler(colunas));
  const perfil = data as unknown as {
    nome: string;
    papel: string;
    ativo: boolean;
    administrador: boolean | null;
    acesso_monitoramento: boolean | null;
    papel_agendamento: string | null;
    fiscal_agendamento?: boolean | null;
    papel_compras?: string | null;
    papel_estoque?: string | null;
    papel_fiscal?: string | null;
    papel_clientes?: string | null;
    papel_vendas?: string | null;
    vendas_visao?: string | null;
    papel_bi?: string | null;
  } | null;
  if (!perfil || !perfil.ativo) return null;
  return {
    id: auth.user.id,
    email: auth.user.email ?? '',
    nome: perfil.nome,
    administrador: perfil.administrador === true,
    fiscalAgendamento: perfil.papel_agendamento === 'operador' && perfil.fiscal_agendamento === true,
    papeis: {
      monitoramento: perfil.acesso_monitoramento ? (perfil.papel as Papel) : null,
      agendamento: (perfil.papel_agendamento as Papel | null) ?? null,
      compras: (perfil.papel_compras as Papel | null | undefined) ?? null,
      estoque: (perfil.papel_estoque as Papel | null | undefined) ?? null,
      fiscal: (perfil.papel_fiscal as Papel | null | undefined) ?? null,
      clientes: (perfil.papel_clientes as Papel | null | undefined) ?? null,
      vendas: (perfil.papel_vendas as Papel | null | undefined) ?? null,
      bi: (perfil.papel_bi as Papel | null | undefined) ?? null,
    },
    visaoVendas: perfil.vendas_visao ?? null,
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

/** Usuário com acesso ao Compras (papel = papel nesse sistema). */
export async function usuarioCompras(): Promise<Usuario | null> {
  const u = await usuarioPortal();
  if (!u || !u.papeis.compras) return null;
  return { ...u, papel: u.papeis.compras };
}

/** Usuário com acesso ao Estoque (papel = papel nesse sistema, 07/12/2026). */
export async function usuarioEstoque(): Promise<Usuario | null> {
  const u = await usuarioPortal();
  if (!u || !u.papeis.estoque) return null;
  return { ...u, papel: u.papeis.estoque };
}

/** Usuário com acesso ao Fiscal (papel = papel nesse sistema, 10/12/2026). */
export async function usuarioFiscal(): Promise<Usuario | null> {
  const u = await usuarioPortal();
  if (!u || !u.papeis.fiscal) return null;
  return { ...u, papel: u.papeis.fiscal };
}

/** Usuário com acesso ao Cadastro de Clientes (11/12/2026). Papel: admin = Cadastro, operador = Vendedor, leitor = Consulta. */
export async function usuarioClientes(): Promise<Usuario | null> {
  const u = await usuarioPortal();
  if (!u || !u.papeis.clientes) return null;
  return { ...u, papel: u.papeis.clientes };
}

/**
 * Arquivo do Cadastro de Clientes (0062): perfil Cadastro ou administrador do portal (mesmo sem papel no módulo; aí
 * entra como Consulta nas telas, só leitura). Mesma regra de cli_pode_arquivo() no banco.
 */
export async function usuarioArquivoClientes(): Promise<Usuario | null> {
  const u = await usuarioPortal();
  if (!u || !(u.papeis.clientes === 'admin' || u.administrador)) return null;
  return { ...u, papel: u.papeis.clientes ?? 'leitor' };
}

/** Usuário com acesso ao Vendas (11/12/2026). Leitor consulta; operador também ajusta metas; admin também os parâmetros. */
export async function usuarioVendas(): Promise<Usuario | null> {
  const u = await usuarioPortal();
  if (!u || !u.papeis.vendas) return null;
  return { ...u, papel: u.papeis.vendas };
}

/** Usuário com acesso ao BI Vendas (17/12/2026). Só consulta: o único papel é leitor. */
export async function usuarioBi(): Promise<Usuario | null> {
  const u = await usuarioPortal();
  if (!u || !u.papeis.bi) return null;
  return { ...u, papel: u.papeis.bi };
}

/**
 * Fiscal (10/12/2026): administrador ou operador do Fiscal, ou, como antes, administrador do Agendamento ou
 * Operador + Fiscal. Avalia e libera devoluções e assina o Relatório de movimentação.
 */
export const ehFiscal = (u: UsuarioPortal) =>
  u.papeis.fiscal === 'admin' || u.papeis.fiscal === 'operador' || u.papeis.agendamento === 'admin' || u.fiscalAgendamento;

/**
 * Para as APIs que o Agendamento e o Fiscal dividem (devoluções, movimentação, assinatura): usuário com acesso a
 * um dos dois. null se não tem nenhum.
 */
export async function usuarioAgendamentoOuFiscal(): Promise<UsuarioPortal | null> {
  const u = await usuarioPortal();
  return u && (u.papeis.agendamento || u.papeis.fiscal) ? u : null;
}
