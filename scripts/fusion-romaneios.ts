/**
 * Robô do Fusion DMS, versão executável (item 64): para cada ID de carga do banco, abre o
 * "Relatório Realizado da Carga" do Fusion e guarda a relação de pedidos e NFs.
 *
 * O ID de carga da planilha diária É o número do romaneio no Fusion, e o relatório tem
 * endereço fixo: .../gestaoromaneio/get_relatorio_romaneio.php?r=<ID>. Por isso o robô não
 * navega pelos menus nem imprime PDF: só abre esse endereço e lê a tabela da página.
 *
 * Login: VOCÊ entra no Fusion na janela que o robô abre (nenhuma senha é guardada).
 * A sessão fica em dados-locais/fusion-perfil (fora do git) e costuma valer nas próximas vezes.
 *
 * Saída: dados-locais/fusion/romaneios.json (fora do git; tem dados de clientes).
 * Retoma de onde parou: IDs já lidos com sucesso são pulados.
 *
 * Uso:
 *   npm run fusion -- --de 2026-09-22 --ate 2026-11-18
 *   npm run fusion                                   (só hoje)
 *   npm run fusion -- --de 2026-11-18 --ate 2026-11-18 --refazer   (lê de novo mesmo os já lidos)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { createClient } from '@supabase/supabase-js';
import puppeteer from 'puppeteer-core';

process.loadEnvFile('.env.local');

const URL_RELATORIO = (id: string) => `https://fusiondms.com.br/html/track/gestaoromaneio/get_relatorio_romaneio.php?r=${encodeURIComponent(id)}`;
const PASTA = resolve('dados-locais/fusion');
const ARQUIVO = resolve(PASTA, 'romaneios.json');
const PERFIL = resolve('dados-locais/fusion-perfil');
const PAUSA_MS = 1500; // entre um relatório e outro (não sobrecarregar o Fusion)

interface Leitura {
  id: string;
  data: string;
  lidoEm: string;
  ok: boolean;
  erro?: string;
  cabecalho?: Record<string, string>;
  colunas?: string[];
  pedidos?: string[][];
}

const valor = (args: string[], nome: string) => {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : undefined;
};
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

function navegador(): string {
  const c = [
    process.env.NAVEGADOR_PDF,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].find((p) => p && existsSync(p));
  if (!c) throw new Error('Edge/Chrome não encontrado. Defina NAVEGADOR_PDF no .env.local.');
  return c;
}

/**
 * Lê a página do relatório. Vai como TEXTO (não função) para o navegador: assim o
 * transpilador do script não injeta nada que o navegador não conheça.
 */
const EXTRAIR = `(() => {
  const txt = document.body ? document.body.innerText || '' : '';
  const campo = (rotulo) => {
    const m = txt.match(new RegExp(rotulo + '\\\\s*([^\\\\n\\\\t]*)'));
    return m ? m[1].trim() : '';
  };
  const limpa = (el) => (el.innerText || '').replace(/\\s+/g, ' ').trim();
  let melhor = null;
  for (const t of document.querySelectorAll('table')) {
    const trs = Array.from(t.querySelectorAll('tr'));
    if (!trs.length) continue;
    const cab = limpa(trs[0]);
    if (/\\bNF\\b/.test(cab) && /Pedido/i.test(cab) && (!melhor || trs.length > melhor.length)) melhor = trs;
  }
  let colunas = [], pedidos = [];
  if (melhor) {
    colunas = Array.from(melhor[0].querySelectorAll('th,td')).map(limpa);
    pedidos = melhor.slice(1).map((tr) => Array.from(tr.querySelectorAll('td')).map(limpa)).filter((l) => l.some(Boolean));
  }
  return {
    temRelatorio: /Romaneio/i.test(txt) && /Rela[cç][aã]o dos pedidos/i.test(txt),
    cabecalho: {
      romaneio: campo('Romaneio:'),
      cargaErp: (txt.match(/Carga ERP:\\s*(\\d+)/) || [])[1] || '',
      inicio: campo('Data In[ií]cio:'),
      termino: campo('Data T[ée]rmino:'),
      destino: campo('Destino:'),
      veiculo: campo('Ve[ií]culo:'),
      entregas: (txt.match(/(\\d+)\\s*Entregas/) || [])[1] || '',
      pedidos: (txt.match(/(\\d+)\\s*Pedidos/) || [])[1] || '',
      valorCarga: campo('Valores da Carga:'),
    },
    colunas,
    pedidos,
  };
})()`;

async function main() {
  const args = process.argv.slice(2);
  const de = valor(args, '--de') ?? hoje();
  const ate = valor(args, '--ate') ?? de;
  const refazer = args.includes('--refazer');
  if (![de, ate].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) || de > ate) throw new Error('Datas inválidas (use AAAA-MM-DD).');

  // IDs de carga do período, direto do banco.
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const ids: { id: string; data: string }[] = [];
  for (let p = 0; ; p++) {
    const { data, error } = await sb.from('entregas').select('data,id_carga').gte('data', de).lte('data', ate).order('data').order('id_carga').range(p * 1000, p * 1000 + 999);
    if (error) throw new Error(error.message);
    ids.push(...data.filter((x) => /^\d+$/.test(x.id_carga)).map((x) => ({ id: x.id_carga as string, data: x.data as string })));
    if (data.length < 1000) break;
  }

  mkdirSync(PASTA, { recursive: true });
  const salvas: Record<string, Leitura> = existsSync(ARQUIVO) ? JSON.parse(readFileSync(ARQUIVO, 'utf8')) : {};
  const fila = ids.filter((x) => refazer || !salvas[x.id]?.ok);
  console.log(`Período ${de} a ${ate}: ${ids.length} ID(s) de carga no banco, ${fila.length} para ler.`);
  if (!fila.length) return;

  const browser = await puppeteer.launch({
    executablePath: navegador(),
    headless: false,
    userDataDir: PERFIL,
    defaultViewport: null,
    args: ['--no-first-run', '--no-default-browser-check'],
  });
  const salvar = () => writeFileSync(ARQUIVO, JSON.stringify(salvas, null, 1));
  try {
    const page = (await browser.pages())[0] ?? (await browser.newPage());

    // 1. Sessão: testa o primeiro relatório; se não abrir, pede o login na janela.
    const ler = async (id: string) => {
      await page.goto(URL_RELATORIO(id), { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForNetworkIdle({ idleTime: 500, timeout: 15000 }).catch(() => undefined);
      return (await page.evaluate(EXTRAIR)) as { temRelatorio: boolean; cabecalho: Record<string, string>; colunas: string[]; pedidos: string[][] };
    };
    let teste = await ler(fila[0].id);
    while (!teste.temRelatorio) {
      await page.goto('https://fusiondms.com.br/', { waitUntil: 'domcontentloaded' }).catch(() => undefined);
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      await rl.question('\n>> Faça o login no Fusion na janela do navegador que abriu. Depois aperte Enter aqui. ');
      rl.close();
      teste = await ler(fila[0].id);
      if (!teste.temRelatorio) console.log('   O relatório ainda não abriu (login não concluído?). Tente de novo.');
    }
    console.log('Sessão do Fusion ok. Lendo os relatórios...');
    if (teste.colunas.length) console.log(`Colunas da relação de pedidos: ${teste.colunas.join(' | ')}`);

    // 2. Um relatório por ID, com pausa entre eles.
    let ok = 0, vazios = 0, falhas = 0;
    for (const [i, x] of fila.entries()) {
      try {
        const r = i === 0 ? teste : await ler(x.id);
        if (!r.temRelatorio) throw new Error('relatório não abriu (sessão expirou?)');
        salvas[x.id] = { id: x.id, data: x.data, lidoEm: new Date().toISOString(), ok: true, cabecalho: r.cabecalho, colunas: r.colunas, pedidos: r.pedidos };
        if (r.pedidos.length) ok++;
        else vazios++;
      } catch (e) {
        falhas++;
        salvas[x.id] = { id: x.id, data: x.data, lidoEm: new Date().toISOString(), ok: false, erro: (e as Error).message };
        if (/sess[aã]o expirou/.test((e as Error).message)) {
          salvar();
          throw new Error('A sessão do Fusion caiu. Rode o mesmo comando de novo: ele continua de onde parou.');
        }
      }
      if ((i + 1) % 10 === 0 || i === fila.length - 1) {
        salvar();
        console.log(`  ${i + 1}/${fila.length} · com pedidos: ${ok} · sem pedidos: ${vazios} · falhas: ${falhas}`);
      }
      await esperar(PAUSA_MS);
    }
    console.log(`\nPronto. Resultado em dados-locais/fusion/romaneios.json (fora do git).`);
  } finally {
    salvar();
    await browser.close();
  }
}

main().catch((e) => {
  console.error(`\nFalha: ${(e as Error).message}`);
  process.exitCode = 1;
});
