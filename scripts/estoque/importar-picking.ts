/**
 * Importa as abas PICKING e PORTA PALETE (esta desde 08/12/2026) das planilhas "GP xx Armazenagem & Endereçamento" para est_picking (07/12/2026). Cada
 * planilha troca todas as posições do seu galpão. Mesma leitura e mesma gravação da tela Estoque → Importar.
 *
 * Uso: npm run estoque-picking -- "dados-locais/estoque/GP 85 Armazenagem & Endereçamento.xlsm" [outros arquivos] [--previa] [--so-porta-palete]
 * --so-porta-palete grava só a aba PORTA PALETE e não mexe nas posições do Picking (que podem ter sido editadas na tela).
 */
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import { gravarPortaPalete, importarGalpao } from '../../src/lib/estoque/pickingBanco';
import { lerPlanilhaPicking } from '../../src/lib/estoque/planilha';

async function main() {
  const arquivos = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!arquivos.length) throw new Error('Informe o caminho das planilhas: npm run estoque-picking -- "dados-locais/estoque/GP 85 ....xlsm"');
  const previa = process.argv.includes('--previa');
  const soPorta = process.argv.includes('--so-porta-palete');
  const sb = previa ? null : createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  for (const arquivo of arquivos) {
    if (!fs.existsSync(arquivo)) throw new Error(`Arquivo não encontrado: ${arquivo}`);
    const r = lerPlanilhaPicking(fs.readFileSync(arquivo));
    console.log(
      `${path.basename(arquivo)}: GP ${r.galpao}, ${r.linhas.length} posições (${r.disponiveis} disponíveis), ${r.portaPalete ? `${r.portaPalete.length} de porta-palete` : 'sem aba PORTA PALETE'}, ${r.avisos.length} aviso(s).`,
    );
    for (const a of r.avisos.slice(0, 10)) console.log(`  aviso: ${a}`);
    if (r.avisos.length > 10) console.log(`  ... e mais ${r.avisos.length - 10} aviso(s).`);
    if (!sb) continue;
    if (soPorta) {
      if (!r.portaPalete) console.log('  sem aba PORTA PALETE: nada gravado.');
      else console.log(`  gravado: ${await gravarPortaPalete(sb, r.galpao, r.portaPalete, 'carga (terminal)')} posições de porta-palete no GP ${r.galpao}; Picking intocado.`);
      continue;
    }
    const g = await importarGalpao(sb, r.galpao, r.linhas, { arquivo: path.basename(arquivo), usuario: { id: null, nome: 'carga inicial (terminal)' }, avisos: r.avisos, portaPalete: r.portaPalete });
    console.log(`  gravado: ${g.posicoes} posições no GP ${r.galpao}${g.portaPalete !== null ? ` e ${g.portaPalete} de porta-palete` : ''}.`);
  }
  if (previa) console.log('Prévia: nada gravado.');
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
