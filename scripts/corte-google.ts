/**
 * Corte das 22h (item 58): grava no banco o dia lido da planilha Google "diária",
 * pela MESMA importação do upload (parser, regras, grava só o que mudou, antes/depois).
 *
 * Uso:
 *   npm run corte-google                                  (hoje, fuso de São Paulo)
 *   npm run corte-google -- --data 2026-11-16
 *   npm run corte-google -- --de 2026-09-22 --ate 2026-11-18 --previa   (reconciliação de vários dias)
 *
 * --previa só mostra o que mudaria. Nada de dado pessoal é impresso (roda também no GitHub Actions):
 * só datas, quantidades e IDs de carga.
 */
import { existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { gravarImportacao, planejarImportacao } from '../src/lib/importacao/gravar';
import { hojeSaoPaulo, planilhaDosDias } from '../src/lib/google/planilha-diaria';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');

const valor = (args: string[], nome: string) => {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : undefined;
};
const somar = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function main() {
  const args = process.argv.slice(2);
  const previa = args.includes('--previa');
  const unico = valor(args, '--data');
  const de = valor(args, '--de') ?? unico ?? hojeSaoPaulo();
  const ate = valor(args, '--ate') ?? unico ?? de;
  if (![de, ate].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) || de > ate) throw new Error('Datas inválidas (use AAAA-MM-DD).');
  const dias: string[] = [];
  for (let d = de; d <= ate; d = somar(d, 1)) dias.push(d);

  const { bytes, encontrados, faltando } = await planilhaDosDias(dias);
  console.log(`Planilha Google: ${encontrados.length} aba(s) de dia encontrada(s) entre ${de} e ${ate}.`);
  if (!encontrados.length) {
    console.log('Nada a gravar (sem aba para o período; ex.: fim de semana ou feriado).');
    return;
  }

  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  // Autoria: o primeiro admin ativo (o corte é automático, sem usuário logado).
  const { data: perfis, error } = await sb.from('perfis').select('id, papel').eq('papel', 'admin').eq('ativo', true).limit(1);
  if (error) throw new Error(error.message);
  const autor = perfis?.[0];
  if (!autor) throw new Error('Nenhum admin ativo para registrar a importação.');

  const nome = `Google Sheets ENTREGAS ${encontrados.length === 1 ? encontrados[0] : `${encontrados[0]} a ${encontrados[encontrados.length - 1]}`}`;
  const r = previa
    ? await planejarImportacao(sb, bytes)
    : await gravarImportacao(sb, { arquivo: bytes, arquivoNome: nome, usuarioId: autor.id, origem: 'google_sheets', podeAtualizarMotivos: false });

  const e = r.contagem.entregas;
  console.log(`${previa ? '[PRÉVIA] ' : ''}${nome}: operações ${e.novas} nova(s), ${e.alteradas} alterada(s), ${e.iguais} igual(is) · avisos: ${r.avisos.length}`);
  // Detalhe: só data, ID de carga, rota e números. Nomes de pessoas não são impressos (log do GitHub Actions).
  const PESSOAIS = /^(motorista|ajudante|ajudante2|recebido_por)/;
  const alteradas = r.alteracoes.filter((x) => x.tabela === 'entregas');
  const chavesAlteradas = new Set(alteradas.map((a) => a.chave));
  for (const l of r.gravar.entregas) {
    const k = `${l.data} | ${l.id_carga}`;
    if (!chavesAlteradas.has(k)) console.log(`  nova      ${k} · ${l.rota} · ${l.pedidos} pedido(s)`);
  }
  for (const a of alteradas.slice(0, 80)) {
    const campos = a.campos.map((c) => (PESSOAIS.test(c.campo) ? `${c.campo} (nome alterado)` : `${c.campo} ${String(c.antes ?? '—')}→${String(c.depois ?? '—')}`));
    console.log(`  alterada  ${a.chave} · ${campos.join(', ')}`);
  }
}

main().catch((e) => {
  console.error(`Falha no corte: ${(e as Error).message}`);
  process.exitCode = 1;
});
