/**
 * Planilha de custos da equipe (pedágio etc., item 78): baixa o .xlsx do Drive e grava os dias pedidos
 * pela importação de custos (só o que mudou, antes/depois, ligação com a rota pelo nome).
 *
 * Roda de noite junto com o corte das 22h: o UTILIZADO é preenchido ao longo do dia (decisão de 19/11/2026).
 * Sem datas, lê os ÚLTIMOS 7 DIAS: quem presta contas atrasado também entra.
 *
 * Uso:
 *   npm run custos
 *   npm run custos -- --de 2026-09-22 --ate 2026-11-19 --previa
 *
 * Nada de nome de pessoa é impresso (roda no GitHub Actions): só datas e quantidades.
 */
import { existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { hojeSaoPaulo } from '../../src/lib/monitoramento/google/planilha-diaria';
import { baixarPlanilhaCustos, idPlanilhaCustos, lerCustos } from '../../src/lib/monitoramento/google/planilha-custos';
import { importarCustos } from '../../src/lib/monitoramento/importacao/custos';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');

const valor = (args: string[], nome: string) => {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : undefined;
};
const somar = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function main() {
  if (!idPlanilhaCustos()) {
    console.log('GOOGLE_PLANILHA_CUSTOS_ID não configurado: planilha de custos não lida.');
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

  const arquivo = await baixarPlanilhaCustos();
  const lidos = lerCustos(arquivo, dias, hoje);
  console.log(`Planilha de custos: ${lidos.lidos.length} aba(s) de dia entre ${de} e ${ate}, ${lidos.lancamentos.length} lançamento(s).`);
  if (!lidos.lidos.length) return;

  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const { data: perfis, error } = await sb.from('perfis').select('id').eq('papel', 'admin').eq('ativo', true).limit(1);
  if (error) throw new Error(error.message);
  if (!perfis?.[0]) throw new Error('Nenhum admin ativo para registrar a importação.');

  const r = await importarCustos(sb, lidos, { usuarioId: perfis[0].id, arquivoNome: `Planilha de custos ${de} a ${ate}`, previa });
  const total = lidos.lancamentos.reduce((s, l) => s + (l.utilizado ?? 0), 0);
  const pendentes = lidos.lancamentos.filter((l) => l.utilizado === null).length;
  console.log(
    `${previa ? '[PRÉVIA] ' : ''}Banco: ${r.novas} novo(s), ${r.alteradas} alterado(s), ${r.removidas} removido(s), ${r.iguais} igual(is) · ` +
      `rota achada: ${r.ligacao.nome} pelo nome, ${r.ligacao.nome_parcial} por parte do nome · sem rota: ${r.ligacao.ambiguo} ambíguo(s), ${r.ligacao.sem_equipe} fora da equipe do dia`,
  );
  console.log(`Utilizado no período: R$ ${total.toFixed(2).replace('.', ',')} · ${pendentes} lançamento(s) com UTILIZADO vazio.`);
}

main().catch((e) => {
  console.error(`Falha na planilha de custos: ${(e as Error).message}`);
  process.exitCode = 1;
});
