import 'server-only';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { lerPlanilha } from '@/lib/importacao/parser';
import type { BaseDados } from './tipos';

/**
 * MODO LOCAL (provisório, até o Supabase estar conectado):
 * lê a planilha .xlsx mais recente da pasta `dados-locais/` (fora do git)
 * ou o caminho definido em DADOS_LOCAIS_XLSX.
 */
export async function carregarBaseLocal(): Promise<BaseDados | { erro: string }> {
  const pasta = path.join(process.cwd(), 'dados-locais');
  let arquivo = process.env.DADOS_LOCAIS_XLSX;
  if (!arquivo) {
    try {
      const nomes = (await readdir(pasta)).filter((n) => /\.xlsx$/i.test(n) && !n.startsWith('~$'));
      const comData = await Promise.all(nomes.map(async (n) => ({ n, t: (await stat(path.join(pasta, n))).mtimeMs })));
      const maisRecente = comData.sort((a, b) => b.t - a.t)[0];
      if (maisRecente) arquivo = path.join(pasta, maisRecente.n);
    } catch {
      /* pasta não existe */
    }
  }
  if (!arquivo) return { erro: 'Nenhuma planilha encontrada. Coloque um arquivo .xlsx na pasta dados-locais/.' };

  const buffer = await readFile(arquivo);
  const r = lerPlanilha(new Uint8Array(buffer));
  return {
    origem: { tipo: 'arquivo_local', nome: path.basename(arquivo), lidoEm: new Date().toISOString() },
    entregas: r.entregas.sort((a, b) => a.data.localeCompare(b.data)),
    devolucoes: r.devolucoes.sort((a, b) => a.data.localeCompare(b.data)),
    avisos: r.avisos,
  };
}
