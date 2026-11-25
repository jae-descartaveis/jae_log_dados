/**
 * Carga de planilhas pelo terminal (primeira carga e histórico).
 * Usa EXATAMENTE a mesma função da tela de importação (gravarImportacao):
 * mesmo parser, mesmas regras, mesmo upsert e registro em `importacoes`.
 *
 * Uso:
 *   npm run importar -- <arquivo.xlsx> [mais arquivos...] [--usuario email@dominio]
 *   npm run importar -- dados-locais/            (todos os .xlsx da pasta)
 *   npm run importar -- arquivo.xlsx --previa    (só mostra o que faria)
 *   npm run importar -- diaria.xlsx --so-dias-novos --a-partir-de 2026-09-22
 *     (planilha "diária" para histórico: só datas que ainda não estão no banco)
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { gravarImportacao, planejarImportacao } from '../../src/lib/monitoramento/importacao/gravar';

process.loadEnvFile('.env.local');

async function main() {
  const args = process.argv.slice(2);
  const previa = args.includes('--previa');
  // Planilha "diária" para histórico: só datas que ainda não estão no banco, e a partir de uma data.
  const apenasDatasNovas = args.includes('--so-dias-novos');
  const iDe = args.indexOf('--a-partir-de');
  const aPartirDe = iDe >= 0 ? args[iDe + 1] : undefined;
  const opcoes = { apenasDatasNovas, aPartirDe };
  const iEmail = args.indexOf('--usuario');
  const email = iEmail >= 0 ? args[iEmail + 1] : null;
  const valores = new Set([iEmail, iDe].filter((x) => x >= 0).map((x) => x + 1));
  const alvos = args.filter((a, i) => !a.startsWith('--') && !valores.has(i));
  if (!alvos.length) throw new Error('Informe ao menos um arquivo .xlsx ou uma pasta.');

  const arquivos: string[] = [];
  for (const a of alvos) {
    if ((await stat(a)).isDirectory()) {
      for (const n of (await readdir(a)).sort()) if (/\.xlsx$/i.test(n) && !n.startsWith('~$')) arquivos.push(path.join(a, n));
    } else arquivos.push(a);
  }

  // Chave secreta: só existe no .env.local desta máquina. Ignora o RLS, por isso o
  // script exige um usuário admin/operador real para registrar a autoria.
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const { data: perfis, error } = await sb.from('perfis').select('id, nome, papel').in('papel', ['admin', 'operador']).eq('ativo', true);
  if (error) throw new Error(error.message);
  let autor: { id: string; nome: string; papel: string } | undefined = perfis?.find((p) => p.papel === 'admin') ?? perfis?.[0];
  if (email) {
    const { data } = await sb.auth.admin.listUsers();
    const u = data.users.find((x) => x.email?.toLowerCase() === email.toLowerCase());
    autor = perfis?.find((p) => p.id === u?.id);
    if (!autor) throw new Error(`Usuário ${email} não encontrado ou sem perfil admin/operador ativo.`);
  }
  if (!autor) throw new Error('Nenhum perfil admin/operador ativo para registrar a importação.');

  for (const arq of arquivos) {
    const bytes = new Uint8Array(await readFile(arq));
    const nome = path.basename(arq);
    const r = previa
      ? await planejarImportacao(sb, bytes, opcoes)
      : await gravarImportacao(sb, { arquivo: bytes, arquivoNome: nome, usuarioId: autor.id, origem: 'upload_xlsx', podeAtualizarMotivos: autor.papel === 'admin', opcoes });
    const c = r.contagem;
    console.log(
      `${previa ? '[PRÉVIA] ' : ''}${nome} (${r.datas.primeira} a ${r.datas.ultima}) · ` +
        `operações: ${c.entregas.novas} novas, ${c.entregas.alteradas} alteradas, ${c.entregas.iguais} iguais · ` +
        `devoluções: ${c.devolucoes.novas} novas, ${c.devolucoes.alteradas} alteradas, ${c.devolucoes.iguais} iguais · ` +
        `motivos: ${r.motivos.length} · avisos: ${r.avisos.length}` +
        ('importacaoId' in r ? ` · importação #${r.importacaoId} por ${autor.nome}` : ''),
    );
  }
}

main().catch((e) => {
  console.error('ERRO:', e instanceof Error ? e.message : e);
  process.exit(1);
});
