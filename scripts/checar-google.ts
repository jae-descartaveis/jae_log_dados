/**
 * Verifica o acesso do robô (conta de serviço) à planilha diária.
 * Uso: npm run checar-google
 * Nunca exibe a chave; mostra só o e-mail do robô e o resultado.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { JWT } from 'google-auth-library';

function lerEnvLocal(): Record<string, string> {
  const arq = resolve('.env.local');
  if (!existsSync(arq)) return {};
  const env: Record<string, string> = {};
  for (const linha of readFileSync(arq, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return env;
}

async function main() {
  const env = { ...lerEnvLocal(), ...process.env } as Record<string, string | undefined>;
  const arqCred = resolve(env.GOOGLE_CREDENCIAIS_ARQUIVO || 'credenciais-google.json');
  const id = env.GOOGLE_PLANILHA_DIARIA_ID;

  console.log('1. Arquivo de chave');
  if (!existsSync(arqCred)) return falha(`não encontrado: ${arqCred}`);
  const cred = JSON.parse(readFileSync(arqCred, 'utf8'));
  console.log(`   OK — robô: ${cred.client_email}`);

  console.log('2. Login do robô no Google');
  const auth = new JWT({
    email: cred.client_email,
    key: cred.private_key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  });
  try {
    await auth.getAccessToken();
    console.log('   OK — a chave é válida');
  } catch (e) {
    return falha(`a chave foi recusada (${(e as Error).message}). Gere uma nova chave no passo 4 do guia.`);
  }

  console.log('3. Acesso à planilha diária');
  if (!id) return falha('GOOGLE_PLANILHA_DIARIA_ID vazio no .env.local');
  try {
    const r = await auth.request<{ properties?: { title?: string }; sheets?: { properties?: { title?: string } }[] }>({
      url: `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}?fields=properties.title,sheets.properties.title`,
      timeout: 20000,
    });
    const abas = (r.data.sheets ?? []).map((s) => s.properties?.title ?? '');
    const dias = abas.filter((t) => /^\d{2}-\d{2}-\d{4}$/.test(t));
    console.log(`   OK — planilha "${r.data.properties?.title}" com ${abas.length} abas (${dias.length} no formato DD-MM-AAAA)`);
    if (dias.length) console.log(`   Últimas abas de dia: ${dias.slice(-3).join(', ')}`);
    console.log('\nACESSO LIBERADO. Pode avisar o Claude: "acesso Google liberado".');
  } catch (e) {
    const err = e as { response?: { status?: number }; code?: number | string };
    const status = Number(err.response?.status ?? err.code);
    if (status === 403 || status === 404) {
      console.log('   AINDA SEM ACESSO — a planilha não está compartilhada com o robô (ou o pedido ainda não foi aprovado).');
      console.log(`   O administrador precisa compartilhar com: ${cred.client_email} (Leitor).`);
      process.exitCode = 2;
    } else if (status === 400) {
      falha('ID da planilha inválido. Confira o trecho entre /d/ e /edit.');
    } else {
      falha((e as Error).message);
    }
  }
}

function falha(msg: string) {
  console.log(`   ERRO — ${msg}`);
  process.exitCode = 1;
}

main();
