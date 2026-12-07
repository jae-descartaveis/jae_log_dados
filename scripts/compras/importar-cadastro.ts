/**
 * Importa o cadastro do Compras (aba "matriz" do Excel do setor) para cp_cadastro. Troca o cadastro inteiro.
 * O mesmo pode ser feito pela tela Compras → Cadastro (administrador ou operador do Compras).
 *
 * Uso: npm run compras-cadastro -- "dados-locais/ARQUIVO.xlsx" [--previa]
 */
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import { gravarCadastro, lerPlanilhaCadastro } from '../../src/lib/compras/cadastro';

async function main() {
  const arquivo = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!arquivo || !fs.existsSync(arquivo)) throw new Error('Informe o caminho do Excel: npm run compras-cadastro -- "dados-locais/ARQUIVO.xlsx"');
  const { linhas, avisos } = lerPlanilhaCadastro(fs.readFileSync(arquivo));
  const grupos = new Set(linhas.map((l) => l.codigo_compras)).size;
  const compradores = [...new Set(linhas.map((l) => l.comprador ?? '(sem comprador)'))].sort();
  console.log(`${linhas.length} itens em ${grupos} grupos (Código Compras). Compradores: ${compradores.join(', ')}.`);
  for (const a of avisos.slice(0, 20)) console.log(`aviso: ${a}`);
  if (avisos.length > 20) console.log(`... e mais ${avisos.length - 20} aviso(s).`);
  if (process.argv.includes('--previa')) return console.log('Prévia: nada gravado.');
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const r = await gravarCadastro(sb, linhas, { arquivo: path.basename(arquivo), usuario: 'terminal' });
  console.log(`Gravado: ${r.itens} itens, ${r.grupos} grupos.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
