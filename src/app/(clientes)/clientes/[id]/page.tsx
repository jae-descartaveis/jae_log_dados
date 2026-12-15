import { notFound, redirect } from 'next/navigation';
import { DetalheSolicitacao } from '@/components/clientes/DetalheSolicitacao';
import { Topo } from '@/components/comum/Topo';
import { conferirNoSig } from '@/lib/clientes/baixaSig';
import { carregarBase, carregarDetalhe } from '@/lib/clientes/banco';
import { ultimaAnalise } from '@/lib/clientes/credito/banco';
import { vendedoresSig } from '@/lib/clientes/consultas';
import { grupoPorRaiz } from '@/lib/clientes/roboSig';
import { codigo, perfilDe } from '@/lib/clientes/tipos';
import { supabaseAdmin, usuarioArquivoClientes, usuarioClientes } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
// Agente de crédito: a análise roda em ações desta tela (até ~2 minutos com as consultas e a IA).
export const maxDuration = 300;

/**
 * Detalhe da solicitação: situação, ações do perfil, documentos, dados e histórico. ?enviada=1 e ?falhou=N vêm
 * da Nova solicitação (resultado do envio dos anexos).
 */
export default async function PaginaSolicitacao({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ enviada?: string; falhou?: string; erro?: string }>;
}) {
  // Administrador do portal sem papel no módulo entra pelo Arquivo, só para ler (0062).
  const usuario = (await usuarioClientes()) ?? (await usuarioArquivoClientes());
  if (!usuario) redirect('/inicio');
  const podeArquivo = usuario.papeis.clientes === 'admin' || usuario.administrador;
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const base = await carregarBase();
  let d = await carregarDetalhe(id, base.pessoas);
  if (!d) notFound();
  // Aprovada: procura o cliente no SIG; achando o cadastro dela, dá baixa sozinha e relê (migração 0059).
  const sig = d.solicitacao.etapa === 'aprovada' ? ((await conferirNoSig([d.solicitacao])).get(d.solicitacao.id) ?? null) : null;
  if (sig?.marcada) d = (await carregarDetalhe(id, base.pessoas)) ?? d;
  const sol = d.solicitacao;
  // Quem aprova escolhe o vendedor do SIG: a lista vem do SIG (se não responder, o código é digitado).
  const aprovavel = ['recebida', 'em_analise', 'aguardando_documentos'].includes(sol.etapa);
  const aprova = aprovavel && perfilDe(usuario.papel) === 'cadastro';
  // Mesma raiz de CNPJ num grupo do SIG (0070): a aprovação sinaliza e sugere o grupo.
  const [vendedores, grupoRaiz] = aprova
    ? await Promise.all([vendedoresSig(), grupoPorRaiz(supabaseAdmin(), sol.doc).catch(() => null)])
    : [[], null];
  // Agente de crédito (0071): o vendedor nunca recebe a análise.
  const analise = perfilDe(usuario.papel) === 'vendedor' ? null : await ultimaAnalise(sol.id).catch(() => null);
  const falhou = Number(q.falhou) || 0;
  const aviso = falhou
    ? { tipo: 'erro' as const, texto: `Solicitação ${codigo(sol.numero)} criada, mas ${falhou} arquivo(s) não foram enviados. Anexe de novo em Documentos. ${(q.erro ?? '').slice(0, 300)}` }
    : q.enviada
      ? { tipo: 'ok' as const, texto: `Solicitação ${codigo(sol.numero)} enviada ao cadastro.` }
      : null;
  return (
    <>
      <Topo usuario={usuario} ativo="cliSolicitacoes" sistema="clientes" />
      <DetalheSolicitacao
        sol={sol}
        perfil={perfilDe(usuario.papel)}
        euId={usuario.id}
        parecer={d.parecer}
        estados={d.estados}
        arquivos={d.arquivos}
        historico={d.historico}
        adicionais={d.adicionais}
        docsDaLista={base.documentos.filter((x) => x.tipo === sol.tipo && x.ativo).map((x) => x.nome)}
        aviso={aviso}
        sig={sig && !sig.marcada ? { existente: sig.existente, erro: sig.erro } : null}
        vendedores={vendedores}
        grupoRaiz={grupoRaiz}
        podeArquivo={podeArquivo}
        analise={analise}
      />
    </>
  );
}
