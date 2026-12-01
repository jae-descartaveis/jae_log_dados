/**
 * Planilha do SAC, aba OCORRENCIAS (pedido de 01/12/2026): grava no banco as ocorrências de 22/09/2026 em
 * diante (só o que mudou, antes/depois) e liga cada uma ao romaneio do Fusion pela NF. Roda depois do robô do
 * Fusion (workflow "Romaneios do Fusion"), para a ligação já achar os romaneios do dia.
 *
 * Uso:
 *   npm run ocorrencias
 *   npm run ocorrencias -- --previa      (só mostra o que mudaria)
 *
 * Nada de nome de pessoa ou cliente é impresso (roda no GitHub Actions): só datas, NFs e quantidades.
 */
import { existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { idPlanilhaOcorrencias, lerOcorrencias } from '../../src/lib/monitoramento/google/planilha-ocorrencias';
import { importarOcorrencias } from '../../src/lib/monitoramento/importacao/ocorrencias';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');

async function main() {
  if (!idPlanilhaOcorrencias()) {
    console.log('GOOGLE_PLANILHA_OCORRENCIAS_ID não configurado: planilha de ocorrências não lida.');
    return;
  }
  const previa = process.argv.includes('--previa');
  const lido = await lerOcorrencias();
  const datas = lido.ocorrencias.map((o) => o.data).sort();
  console.log(`Planilha de ocorrências: aba "${lido.aba}" com ${lido.linhas} linha(s) com NF; ${lido.ocorrencias.length} desde 22/09/2026 (${datas[0] ?? '—'} a ${datas.at(-1) ?? '—'}).`);

  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const { data: perfis, error } = await sb.from('perfis').select('id').eq('papel', 'admin').eq('ativo', true).limit(1);
  if (error) throw new Error(error.message);
  if (!perfis?.[0]) throw new Error('Nenhum admin ativo para registrar a importação.');

  const r = await importarOcorrencias(sb, lido, { usuarioId: perfis[0].id, arquivoNome: 'Google Sheets OCORRENCIAS (SAC)', previa });
  console.log(
    `${previa ? '[PRÉVIA] ' : ''}Banco: ${r.novas} nova(s), ${r.alteradas} alterada(s), ${r.removidas} removida(s), ${r.iguais} igual(is) · ` +
      `sem romaneio do Fusion achado pela NF: ${r.semRomaneio}`,
  );
  for (const a of r.avisos.slice(0, 20)) console.log(`  aviso: ${a.mensagem}`);
  if (r.avisos.length > 20) console.log(`  ... e mais ${r.avisos.length - 20} aviso(s)`);
  if (!previa) console.log(r.importacaoId ? `Importação registrada: #${r.importacaoId}.` : 'Nada mudou: nada registrado.');
}

main().catch((e) => {
  console.error(`Falha na planilha de ocorrências: ${(e as Error).message}`);
  process.exitCode = 1;
});
