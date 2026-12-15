import { redirect } from 'next/navigation';
import { NovaSolicitacao } from '@/components/clientes/NovaSolicitacao';
import { Topo } from '@/components/comum/Topo';
import { carregarBase } from '@/lib/clientes/banco';
import { perfilDe } from '@/lib/clientes/tipos';
import { usuarioClientes } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
// Agente de crédito: a análise roda em ações desta tela (até ~2 minutos com as consultas e a IA).
export const maxDuration = 300;

/** Nova solicitação: vendedor e cadastro (a consulta só acompanha). */
export default async function PaginaNovaSolicitacao() {
  const usuario = await usuarioClientes();
  if (!usuario) redirect('/inicio');
  const perfil = perfilDe(usuario.papel);
  if (perfil === 'consulta') redirect('/clientes');
  const base = await carregarBase();
  return (
    <>
      <Topo usuario={usuario} ativo="cliNova" sistema="clientes" />
      <NovaSolicitacao perfil={perfil} eu={usuario.nome} vendedores={base.pessoas.filter((p) => p.perfil === 'vendedor')} documentos={base.documentos} obrigatorios={base.camposObrigatorios} />
    </>
  );
}
