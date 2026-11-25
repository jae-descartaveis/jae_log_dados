/**
 * Planilha de vales (itens 47 e 54): grava no banco os vales dos dias pedidos (só o que mudou, antes/depois,
 * ligação com a operação pela placa). Roda de noite com o corte das 22h; sem datas, relê os ÚLTIMOS 7 DIAS
 * (o STATUS é preenchido ao longo do dia e às vezes depois).
 *
 * Uso:
 *   npm run vales
 *   npm run vales -- --de 2026-09-22 --ate 2026-11-23 --previa   (nada antes de 22/09/2026, a régua base)
 *
 * Nada de nome de pessoa ou cliente é impresso (roda no GitHub Actions): só datas e quantidades.
 */
import { existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { hojeSaoPaulo } from '../../src/lib/monitoramento/google/planilha-diaria';
import { idPlanilhaVales, lerVales } from '../../src/lib/monitoramento/google/planilha-vales';
import { importarVales } from '../../src/lib/monitoramento/importacao/vales';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');

const valor = (args: string[], nome: string) => {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : undefined;
};
const somar = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function main() {
  if (!idPlanilhaVales()) {
    console.log('GOOGLE_PLANILHA_VALES_ID não configurado: planilha de vales não lida.');
    return;
  }
  const args = process.argv.slice(2);
  const previa = args.includes('--previa');
  const hoje = hojeSaoPaulo();
  const de = valor(args, '--de') ?? somar(hoje, -6);
  const ate = valor(args, '--ate') ?? (valor(args, '--de') ? de : hoje);
  if (![de, ate].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) || de > ate) throw new Error('Datas inválidas (use AAAA-MM-DD).');
  const dias: string[] = [];
  for (let d = de; d <= ate; d = somar(d, 1)) dias.push(d);

  const lido = await lerVales(dias, hoje);
  console.log(`Planilha de vales: ${lido.lidos.length} aba(s) de dia entre ${de} e ${ate}, ${lido.vales.length} vale(s).`);
  if (!lido.lidos.length) return;

  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const { data: perfis, error } = await sb.from('perfis').select('id').eq('papel', 'admin').eq('ativo', true).limit(1);
  if (error) throw new Error(error.message);
  if (!perfis?.[0]) throw new Error('Nenhum admin ativo para registrar a importação.');

  const r = await importarVales(sb, lido, { usuarioId: perfis[0].id, arquivoNome: `Planilha de vales ${de} a ${ate}`, previa });
  const st = { SIM: 0, NÃO: 0, vazio: 0 };
  for (const v of lido.vales) v.status ? st[v.status]++ : st.vazio++;
  console.log(
    `${previa ? '[PRÉVIA] ' : ''}Banco: ${r.novas} novo(s), ${r.alteradas} alterado(s), ${r.removidas} removido(s), ${r.iguais} igual(is) · ` +
      `status: ${st.SIM} realizado(s), ${st['NÃO']} não realizado(s), ${st.vazio} sem retorno · sem operação com a mesma placa no dia: ${r.semOperacao}`,
  );
  for (const a of r.avisos.filter((x) => x.tipo !== 'informativo').slice(0, 20)) console.log(`  aviso: ${a.mensagem}`);
}

main().catch((e) => {
  console.error(`Falha na planilha de vales: ${(e as Error).message}`);
  process.exitCode = 1;
});
