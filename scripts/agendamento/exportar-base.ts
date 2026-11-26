/**
 * Extração da base completa do Agendamento para um arquivo no computador (mesmo conteúdo do botão
 * "Exportar base completa" em Parâmetros). Grava em dados-locais/ (fora do git: dados reais).
 *
 * Uso: npx tsx --env-file=.env.local scripts/agendamento/exportar-base.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { planilhaBaseCompleta } from '../../src/lib/agendamento/exportar';

async function main() {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const inicio = Date.now();
  const bytes = await planilhaBaseCompleta(sb);
  const dia = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  mkdirSync(resolve('dados-locais'), { recursive: true });
  const arquivo = resolve('dados-locais', `agendamento-base-completa-${dia}.xlsx`);
  writeFileSync(arquivo, bytes);
  console.log(`Gravado ${arquivo} (${(bytes.length / 1024 / 1024).toFixed(1)} MB em ${((Date.now() - inicio) / 1000).toFixed(1)} s)`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
