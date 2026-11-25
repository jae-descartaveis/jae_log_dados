import { revalidatePath } from 'next/cache';
import { gravarImportacao } from '@/lib/monitoramento/importacao/gravar';
import { importarVales } from '@/lib/monitoramento/importacao/vales';
import { importarCustos } from '@/lib/monitoramento/importacao/custos';
import { hojeSaoPaulo, planilhaDosDias } from '@/lib/monitoramento/google/planilha-diaria';
import { idPlanilhaDevolucoes, lerPlanilhaDevolucoes } from '@/lib/monitoramento/google/planilha-devolucoes';
import { idPlanilhaVales, lerVales } from '@/lib/monitoramento/google/planilha-vales';
import { baixarPlanilhaCustos, idPlanilhaCustos, lerCustos } from '@/lib/monitoramento/google/planilha-custos';
import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export interface PassoEnvio {
  nome: string;
  ok: boolean;
  resumo: string;
}
export interface RespostaEnvio {
  data: string;
  passos: PassoEnvio[];
  enviadoEm: string;
}

/**
 * "Enviar para o dashboard" (item 84): grava o dia COMO ESTÁ AGORA nas planilhas, pela mesma importação do
 * corte das 22h (só o que mudou, antes/depois, autoria de quem clicou). Serve para gerar o relatório do dia no
 * fim do expediente sem esperar o corte. O corte das 22h roda depois e corrige o que ainda estiver incompleto.
 * Cada fonte é independente: uma falha não impede as outras. Romaneios do Fusion ficam com o robô.
 */
export async function POST(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return Response.json({ erro: 'Não autorizado.' }, { status: 401 });
  if (usuario.papel === 'leitor') return Response.json({ erro: 'Seu perfil não tem permissão para enviar dados ao dashboard.' }, { status: 403 });
  const corpo = (await req.json().catch(() => ({}))) as { data?: string };
  const data = corpo.data && /^\d{4}-\d{2}-\d{2}$/.test(corpo.data) ? corpo.data : hojeSaoPaulo();
  if (data > hojeSaoPaulo()) return Response.json({ erro: 'Dia no futuro.' }, { status: 400 });

  const sb = await supabaseServidor();
  const passos: PassoEnvio[] = [];
  const passo = async (nome: string, fn: () => Promise<string>) => {
    try {
      passos.push({ nome, ok: true, resumo: await fn() });
    } catch (e) {
      passos.push({ nome, ok: false, resumo: e instanceof Error ? e.message : 'Erro inesperado.' });
    }
  };
  const quando = `enviado pelo Ao vivo às ${new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}`;
  const mudancas = (novas: number, alteradas: number, iguais: number) => (novas + alteradas ? `${novas} nova(s), ${alteradas} alterada(s), ${iguais} igual(is)` : `nada mudou (${iguais} já no dashboard)`);

  // 1) Operações do dia (planilha diária): a base do relatório. As outras fontes ligam pela operação.
  await passo('Operações', async () => {
    const { bytes, encontrados } = await planilhaDosDias([data]);
    if (!encontrados.length) throw new Error('A planilha diária não tem a aba deste dia.');
    const r = await gravarImportacao(sb, { arquivo: bytes, arquivoNome: `Google Sheets ENTREGAS ${data} (${quando})`, usuarioId: usuario.id, origem: 'google_sheets', podeAtualizarMotivos: false, registrarSemMudanca: false });
    const e = r.contagem.entregas;
    return mudancas(e.novas, e.alteradas, e.iguais);
  });
  // 2) Devoluções (planilha online, inteira: só o que mudou é gravado).
  if (idPlanilhaDevolucoes())
    await passo('Devoluções', async () => {
      const lido = await lerPlanilhaDevolucoes();
      const r = await gravarImportacao(sb, { arquivo: lido.bytes, arquivoNome: `Google Sheets DEVOLUÇÕES (${quando})`, usuarioId: usuario.id, origem: 'google_sheets', podeAtualizarMotivos: usuario.papel === 'admin', registrarSemMudanca: false });
      const d = r.contagem.devolucoes;
      return mudancas(d.novas, d.alteradas, d.iguais);
    });
  // 3) Vales do dia (ligados à operação pela placa, por isso depois das operações).
  if (idPlanilhaVales())
    await passo('Vales', async () => {
      const lido = await lerVales([data]);
      if (!lido.lidos.length) return 'sem aba de vales neste dia';
      const r = await importarVales(sb, lido, { usuarioId: usuario.id, arquivoNome: `Planilha de vales ${data} (${quando})` });
      return mudancas(r.novas, r.alteradas, r.iguais);
    });
  // 4) Custos da equipe do dia (pedágio etc.).
  if (idPlanilhaCustos())
    await passo('Custos da equipe', async () => {
      const lidos = lerCustos(await baixarPlanilhaCustos(), [data]);
      if (!lidos.lidos.length) return 'sem aba de custos neste dia';
      const r = await importarCustos(sb, lidos, { usuarioId: usuario.id, arquivoNome: `Planilha de custos ${data} (${quando})` });
      return mudancas(r.novas, r.alteradas, r.iguais);
    });

  revalidatePath('/dashboard');
  return Response.json({ data, passos, enviadoEm: new Date().toISOString() } satisfies RespostaEnvio, { headers: { 'Cache-Control': 'no-store' } });
}
