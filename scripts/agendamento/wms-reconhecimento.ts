/**
 * Reconhecimento do WMS Nexus (passo 1 da integração, 26/11/2026). SÓ LEITURA.
 *
 * Abre o WMS numa janela do Chrome, faz o login com WMS_USUARIO / WMS_SENHA (.env.local) e ANOTA as chamadas
 * que a tela faz enquanto você navega: Recebimento → Conferência de entrada → Documentos → menu da conferência.
 * Feche a janela quando terminar. Nada é gravado no WMS nem no banco.
 *
 * O que fica anotado (dados-locais/wms/reconhecimento.json, fora do git): endereço, método e tipo de cada
 * chamada, os NOMES dos campos enviados e a ESTRUTURA das respostas (nomes dos campos e tipos). Valores de
 * texto são mascarados; só datas/horários aparecem, para identificar onde ficam início e fim da contagem.
 * A senha nunca é impressa nem gravada.
 *
 * Uso: npx tsx --env-file=.env.local scripts/agendamento/wms-reconhecimento.ts [--saida=nome] [--roteiro="texto"]
 *   --saida: nome do arquivo em dados-locais/wms (padrão: reconhecimento). Ex.: --saida=picking (07/12/2026).
 *   --roteiro: o caminho a fazer na tela, só para lembrar no terminal.
 * Desde 07/12/2026 anota também a ESTRUTURA do corpo enviado (POST/PUT/PATCH/DELETE: nomes e tipos, textos
 * mascarados), para ver como a tela grava. Valores numéricos aparecem só como "number".
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import puppeteer, { type HTTPRequest, type HTTPResponse } from 'puppeteer-core';

const BASE = 'https://jae.wmsnexus.com.br/';
const PASTA = resolve('dados-locais/wms');
const arg = (n: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const SAIDA = resolve(PASTA, `${(arg('saida') ?? 'reconhecimento').replace(/[^w-]/g, '')}.json`);
const ROTEIRO = arg('roteiro') ?? 'Recebimento → Conferência de entrada → (data de hoje) → Documentos → menu da conferência';
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);

const usuario = process.env.WMS_USUARIO ?? '';
const senha = process.env.WMS_SENHA ?? '';
if (!usuario || !senha) {
  console.error('Faltam WMS_USUARIO e/ou WMS_SENHA no .env.local.');
  process.exit(1);
}
if (!CHROME) {
  console.error('Chrome/Edge não encontrado.');
  process.exit(1);
}

const DATA_HORA = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?|^\d{2}\/\d{2}\/\d{4}( \d{2}:\d{2}(:\d{2})?)?$|^\d{2}:\d{2}(:\d{2})?$/;

/** Estrutura de um valor: tipos e nomes de campos; textos mascarados (menos datas/horários). */
function estrutura(v: unknown, prof = 0): unknown {
  if (prof > 6) return '…';
  if (v === null) return null;
  if (Array.isArray(v)) return v.length ? [`${v.length} item(ns)`, estrutura(v[0], prof + 1)] : [];
  if (typeof v === 'object') return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, estrutura(x, prof + 1)]));
  if (typeof v === 'string') return DATA_HORA.test(v.trim()) ? v : `texto(${v.length})`;
  return typeof v;
}

/** Estrutura de um corpo enviado (JSON: nomes e tipos, textos mascarados; formulário: só os nomes), sem valores. */
function camposEnviados(r: HTTPRequest): unknown {
  const corpo = r.postData();
  if (!corpo) return null;
  try {
    const j = JSON.parse(corpo) as unknown;
    // A senha do login nunca é anotada: no formulário de token só os nomes.
    return r.url().includes('/oauth2/') ? Object.keys(j as object) : estrutura(j);
  } catch {
    const p = new URLSearchParams(corpo);
    const k = [...p.keys()];
    return k.length ? k : `corpo(${corpo.length})`;
  }
}

/** Endereço sem valores de consulta (só os nomes dos parâmetros). */
const semValores = (u: string) => {
  const url = new URL(u);
  return `${url.origin}${url.pathname}${[...url.searchParams.keys()].length ? `?${[...url.searchParams.keys()].join('&')}` : ''}`;
};

const chamadas: unknown[] = [];
const paginas = new Set<string>();

async function main() {
const navegador = await puppeteer.launch({ executablePath: CHROME, headless: false, defaultViewport: null, args: ['--start-maximized'] });
const [pg] = await navegador.pages();

pg.on('framenavigated', (f) => f === pg.mainFrame() && paginas.add(semValores(f.url())));
pg.on('response', async (resp: HTTPResponse) => {
  const r = resp.request();
  const tipo = r.resourceType();
  if (!['xhr', 'fetch', 'document'].includes(tipo)) return;
  const ct = resp.headers()['content-type'] ?? '';
  const item: Record<string, unknown> = { tipo, metodo: r.method(), url: semValores(resp.url()), status: resp.status(), contentType: ct, enviados: camposEnviados(r) };
  try {
    if (ct.includes('json')) item.resposta = estrutura(await resp.json());
    else if (ct.includes('html') && tipo !== 'document') item.resposta = `html(${(await resp.text()).length})`;
  } catch {
    /* resposta sem corpo (redirecionamento etc.) */
  }
  chamadas.push(item);
});

await pg.goto(BASE, { waitUntil: 'networkidle2' });

// Login: primeiro campo de texto/e-mail visível = usuário; campo de senha = senha. Anota só a estrutura do formulário.
const formulario = await pg.$$eval('input', (is) => is.map((i) => ({ tipo: i.type, nome: i.name, id: i.id, placeholder: i.placeholder })));
const campoSenha = await pg.$('input[type="password"]');
const campoUsuario = await pg.$('input[type="text"], input[type="email"], input:not([type])');
if (campoSenha && campoUsuario) {
  await campoUsuario.type(usuario, { delay: 20 });
  await campoSenha.type(senha, { delay: 20 });
  await campoSenha.press('Enter');
  console.log(`Login enviado. Faça o caminho: ${ROTEIRO}. Feche a janela ao terminar.`);
} else {
  console.log('Não reconheci o formulário de login; entre manualmente na janela e depois faça o caminho. Feche a janela ao terminar.');
}

await new Promise<void>((ok) => navegador.on('disconnected', () => ok()));

mkdirSync(PASTA, { recursive: true });
writeFileSync(SAIDA, JSON.stringify({ em: new Date().toISOString(), formularioLogin: formulario, paginas: [...paginas], chamadas }, null, 2));
console.log(`Anotadas ${chamadas.length} chamada(s) em ${SAIDA}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
