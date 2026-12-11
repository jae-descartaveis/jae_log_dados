/**
 * Vendas (11/12/2026): grava as tabelas de referência a partir de um JSON local (src/lib/vendas/parametros.ts):
 * equipes, códigos Chamex, metas do mês, metas de markup e dias não úteis. Depois disso, tudo se mantém pela tela
 * Vendas → Parâmetros.
 *
 * Uso: npm run vendas-parametros -- "dados-locais/vendas/parametros-2026-12.json" [--previa]
 */
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import { gravarArquivo, type ArquivoParametros } from '../../src/lib/vendas/parametros';

async function main() {
  const arquivo = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!arquivo || !fs.existsSync(arquivo)) throw new Error('Informe o JSON: npm run vendas-parametros -- "dados-locais/vendas/parametros-AAAA-MM.json"');
  const a = JSON.parse(fs.readFileSync(arquivo, 'utf8')) as ArquivoParametros;
  console.log(
    `Mês ${a.mes}: ${a.equipes?.length ?? 0} vendedoras, ${a.chamex?.length ?? 0} códigos Chamex, metas: ${Object.keys(a.metas?.gerencia ?? {}).length} gerências, ${Object.keys(a.metas?.supervisao ?? {}).length} supervisões, ${Object.keys(a.metas?.vendedora ?? {}).length} vendedoras.`,
  );
  if (process.argv.includes('--previa')) return console.log('Prévia: nada gravado.');
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  for (const l of await gravarArquivo(sb, a)) console.log(`Gravado: ${l}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
