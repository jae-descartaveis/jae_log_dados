import { redirect } from 'next/navigation';
import { carregarBase } from '@/lib/monitoramento/dados/fonte-banco';
import { aplicarFiltros, descreverFiltros } from '@/lib/monitoramento/dados/filtros';
import { decodificarConfig, LIMITE_LINHAS_PADRAO } from '@/lib/monitoramento/relatorios/config';
import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';
import { Relatorio } from './Relatorio';

export const dynamic = 'force-dynamic';

/**
 * Página do relatório: é a mesma usada na pré-visualização (navegador) e na geração do PDF
 * (o servidor abre esta página num navegador headless e imprime).
 */
export default async function PaginaRelatorio({ searchParams }: { searchParams: Promise<{ cfg?: string }> }) {
  const usuario = await usuarioAtual();
  if (!usuario) redirect('/sem-acesso');
  const cfg = decodificarConfig((await searchParams).cfg);
  if (!cfg || (!cfg.blocos.length && !cfg.detalhes.length)) {
    return <main style={{ padding: 32 }}>Relatório sem blocos selecionados. Volte ao dashboard e escolha o que incluir.</main>;
  }
  // Carrega só o período do relatório (otimização, item 51).
  const base = await carregarBase(await supabaseServidor(), { visao: cfg.filtros.visao, periodo: cfg.filtros.periodo || 'todos' });
  const { fe, fd, fdPeriodo } = aplicarFiltros(base, cfg.filtros);
  const geradoEm = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

  return (
    <Relatorio
      cfg={cfg}
      fe={fe}
      fd={fd}
      devolucoesPeriodo={fdPeriodo}
      avisos={base.avisos}
      motivos={base.motivos}
      colaboradores={base.colaboradores}
      devolucoesTodas={base.devolucoesCiclo}
      saidasNF={base.saidasNF}
      ultimaDataDevolucoes={base.ultimaDataDevolucoes}
      financeiro={base.financeiro}
      transportadoras={base.transportadoras}
      vales={base.vales}
      ocorrencias={base.ocorrencias}
      filtrosTexto={descreverFiltros(cfg.filtros)}
      geradoEm={geradoEm}
      geradoPor={usuario.nome}
      limiteLinhas={cfg.tabelasCompletas ? null : LIMITE_LINHAS_PADRAO}
    />
  );
}
