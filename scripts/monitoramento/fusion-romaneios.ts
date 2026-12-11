/**
 * Robô do Fusion DMS, versão executável (docs/monitoramento/RELATORIOS_PDF.md, Parte B): para cada ID de carga,
 * abre o "Relatório Realizado da Carga" do Fusion, extrai Ordem, Pedido, NF e Valor de cada
 * pedido e grava na tabela `pedidos` (só o que mudou, com antes/depois).
 *
 * O ID de carga da planilha diária É o número do romaneio no Fusion, e o relatório tem
 * endereço fixo: .../gestaoromaneio/get_relatorio_romaneio.php?r=<ID>. O robô só abre esse
 * endereço e lê a tabela da página. Nome, endereço e telefone de clientes NÃO são extraídos.
 *
 * Login: VOCÊ entra no Fusion na janela que o robô abre (nenhuma senha é guardada).
 * A sessão fica em dados-locais/fusion-perfil (fora do git) e costuma valer nas próximas vezes.
 *
 * Arquivo intermediário: dados-locais/fusion/romaneios.json (fora do git), para retomar de onde parou.
 *
 * Uso:
 *   npm run fusion -- --de 2026-09-22 --ate 2026-11-18
 *   npm run fusion                                   (só hoje; dia fora do banco usa os IDs da planilha Google)
 *   npm run fusion -- --de ... --ate ... --listar    (só conta os IDs, sem abrir o navegador)
 *   npm run fusion -- --de ... --ate ... --refazer   (lê de novo mesmo os já lidos)
 *   npm run fusion -- --de ... --ate ... --so-gravar (não abre o Fusion: grava o que já foi lido)
 *   npm run fusion -- --de ... --ate ... --previa    (lê, mas só mostra o que gravaria)
 *   npm run fusion -- --automatico                   (sem janela: login com FUSION_USUARIO/FUSION_SENHA)
 *   npm run fusion -- --de 2026-11-05 --ids 1187093,1187095   (romaneios avulsos, gravados com a data de --de)
 *   npm run fusion -- --automatico --novos           (captura rápida, 11/12/2026: só os romaneios que ainda
 *       não têm o custo congelado no banco. Roda neste computador a cada 15 min pelo Agendador de Tarefas
 *       (scripts/monitoramento/fusion-novos.bat): o valor que vale é o de assim que o romaneio sai, e o
 *       agendamento do GitHub atrasa até 2 horas)
 *   npm run fusion -- --de 2026-09-22 --ate 2026-11-23 --completar   (passada de complemento: relê só os
 *       romaneios lidos antes de o robô ler o custo ou o código do cliente, com leitura nova inteira
 *       (pedidos atualizados também). --so-custo é o mesmo comando, nome antigo)
 *
 * Modo automático (GitHub Actions, item 67): navegador invisível e login sozinho com FUSION_USUARIO e
 * FUSION_SENHA (no computador: .env.local; no GitHub: segredos). A senha nunca é impressa nem gravada.
 * A ESTRUTURA do formulário de login (nomes dos campos, nunca o que é digitado) é anotada em
 * dados-locais/fusion/login-formulario.json para ajustar o robô se o login automático não reconhecer a tela.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { createClient } from '@supabase/supabase-js';
import puppeteer from 'puppeteer-core';
import { planilhaDosDias } from '../../src/lib/monitoramento/google/planilha-diaria';
import { compilarTransportadoras } from '../../src/lib/monitoramento/importacao/compilar-transportadoras';
import { importarRomaneios, type RomaneioLido } from '../../src/lib/monitoramento/importacao/fusion';
import type { CabecalhoRomaneio } from '../../src/lib/monitoramento/regras/transportadora';
import { lerPlanilha } from '../../src/lib/monitoramento/importacao/parser';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');

const URL_RELATORIO = (id: string) => `https://fusiondms.com.br/html/track/gestaoromaneio/get_relatorio_romaneio.php?r=${encodeURIComponent(id)}`;
const PASTA = resolve('dados-locais/fusion');
const ARQUIVO = resolve(PASTA, 'romaneios.json');
const PERFIL = resolve('dados-locais/fusion-perfil');
const PAUSA_MS = 1500; // entre um relatório e outro (não sobrecarregar o Fusion)

/** Pedido como sai da página (texto), antes da conversão. */
/** cliente = "Código ERP" do cliente (ex.: "1-21239"); só o código, nunca nome/endereço/telefone (decisão de 23/11/2026). */
type PedidoTexto = { ordem: string; pedido: string; nf: string; valor: string; cliente?: string; pagamento?: string };
interface Leitura {
  id: string;
  data: string;
  lidoEm: string;
  ok: boolean;
  erro?: string;
  pedidosCabecalho?: string;
  pedidos?: PedidoTexto[];
  /** true = lido já com o código do cliente de cada pedido (desde 23/11/2026). */
  clienteLido?: boolean;
  /** true = lido já com o tipo de pagamento de cada pedido (desde 23/11/2026). */
  pagamentoLido?: boolean;
  /** "CUSTO / FRETE" do relatório (texto, ex.: "620,00"); ausente = lido antes de o robô ler o custo. */
  custo?: string;
  /** Veículo, tipo e equipe do cabeçalho (desde 10/12/2026: transportadora e ajudantes). */
  cabecalho?: CabecalhoRomaneio;
}

/** Lido antes de o robô ler custo, código do cliente ou o cabeçalho (veículo e equipe): falta completar. */
// Cabeçalho sem destino = lido antes de 11/12/2026 (sem km); sem Carga ERP = antes da migração 0055: o --completar lê de novo.
const incompleto = (x: Leitura) =>
  x.custo === undefined || !x.clienteLido || !x.pagamentoLido || !x.cabecalho || x.cabecalho.destino === undefined || x.cabecalho.cargaErp === undefined;

const valor = (args: string[], nome: string) => {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : undefined;
};
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const numero = (s: string) => {
  const n = parseFloat(String(s ?? '').replace(/[R$\s]/g, '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

function navegador(): string {
  const c = [
    process.env.NAVEGADOR_PDF,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome', // GitHub Actions (ubuntu)
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
  ].find((p) => p && existsSync(p));
  if (!c) throw new Error('Edge/Chrome não encontrado. Defina NAVEGADOR_PDF no .env.local.');
  return c;
}

/**
 * Lê a página do relatório e devolve SÓ Ordem, Pedido, NF e Valor de cada pedido, mais a
 * contagem de pedidos do cabeçalho e o "CUSTO / FRETE" do romaneio. Vai como TEXTO para o navegador (o transpilador do
 * script não injeta nada que o navegador não conheça).
 */
const EXTRAIR = `(() => {
  const txt = document.body ? document.body.innerText || '' : '';
  const limpa = (el) => (el.innerText || '').replace(/\\s+/g, ' ').trim();
  let melhor = null;
  for (const t of document.querySelectorAll('table')) {
    const trs = Array.from(t.querySelectorAll('tr'));
    if (!trs.length) continue;
    const cab = limpa(trs[0]);
    if (/\\bNF\\b/.test(cab) && /Pedido/i.test(cab) && (!melhor || trs.length > melhor.length)) melhor = trs;
  }
  const pedidos = [];
  if (melhor) {
    const cols = Array.from(melhor[0].querySelectorAll('th,td')).map(limpa);
    const ix = (re) => cols.findIndex((c) => re.test(c));
    const iOrdem = ix(/^Ordem$/i), iPedido = ix(/^Pedido$/i), iNf = ix(/^NF$/i), iValor = ix(/^Valor Pedido$/i), iCliente = ix(/^C[oó]digo ERP$/i), iPag = ix(/^Tipo Pgto\\.?$/i);
    for (const tr of melhor.slice(1)) {
      const td = Array.from(tr.querySelectorAll('td')).map(limpa);
      if (!td.some(Boolean)) continue;
      pedidos.push({
        ordem: iOrdem >= 0 ? td[iOrdem] || '' : '',
        pedido: iPedido >= 0 ? td[iPedido] || '' : '',
        nf: iNf >= 0 ? td[iNf] || '' : '',
        valor: iValor >= 0 ? td[iValor] || '' : '',
        cliente: iCliente >= 0 ? (td[iCliente] || '').replace(/[\\s*]+/g, '') : '',
        pagamento: iPag >= 0 ? (td[iPag] || '').trim() : '',
      });
    }
  }
  return {
    temRelatorio: /Romaneio/i.test(txt) && /Rela[cç][aã]o dos pedidos/i.test(txt),
    pedidosCabecalho: (txt.match(/(\\d+)\\s*Pedidos/) || [])[1] || '',
    custo: (txt.match(/CUSTO\\s*\\/\\s*FRETE\\s*:?\\s*R\\$\\s*([\\d.,]+)/i) || [])[1] || '',
    cabecalho: (() => {
      const linha = (re) => ((txt.match(re) || [])[1] || '').trim();
      const campos = {};
      const mot = linha(/^[ \\t]*Motorista:[ \\t]*(.*)$/m);
      if (mot) campos.motorista = mot;
      for (const m of txt.matchAll(/^[ \\t]*Ajudante[ \\t]*(\\d)[ \\t]*:[ \\t]*(.*)$/gm)) if (m[2].trim()) campos['ajudante' + m[1]] = m[2].trim();
      return {
        veiculoDescricao: linha(/^[ \\t]*Descri[çc][ãa]o Ve[íi]culo:[ \\t]*(.*)$/m) || null,
        tipoVeiculo: linha(/^[ \\t]*Tipo do Ve[íi]culo:[ \\t]*(.*)$/m) || null,
        campos,
        // "418 KM 6033 m" (linha sozinha no cabeçalho) e "Destino: LAGOS": base do km excedente (11/12/2026).
        kmTexto: linha(/^[ \\t]*(\\d+ KM[^\\n]*)$/m) || null,
        destino: linha(/^[ \\t]*Destino:[ \\t]*(.*)$/m) || null,
        // Início e término (fechamento) do romaneio: a 1ª leitura depois do término pode já estar alterada.
        inicioTexto: linha(/^[ \\t]*Data In[íi]cio:[ \\t]*(.*)$/m) || null,
        terminoTexto: linha(/^[ \\t]*Data T[ée]rmino:[ \\t]*(.*)$/m) || null,
        // Campos do relatório "Apuração de Frete" (11/12/2026, migração 0055).
        cargaErp: (txt.match(/Carga ERP:\\s*(\\d+)/i) || [])[1] || null,
        pesoTexto: (txt.match(/Peso Entregas:\\s*([\\d.,]+)/i) || [])[1] || null,
        valorCargaTexto: (txt.match(/Valores da Carga:\\s*R\\$\\s*([\\d.,]+)/i) || [])[1] || null,
        entregasTexto: (txt.match(/^[ \\t]*(\\d+)\\s*Entregas/im) || [])[1] || null,
      };
    })(),
    pedidos,
  };
})()`;

/** Arquivo do primeiro teste tinha todas as colunas: converte para o formato enxuto (sem dados de clientes). */
function enxugar(salvas: Record<string, Leitura & { colunas?: string[] }>) {
  let convertidas = 0;
  for (const [id, x] of Object.entries(salvas)) {
    if (!x.colunas) continue;
    const c = x.colunas;
    const ix = (n: string) => c.indexOf(n);
    const linhas = (x.pedidos as unknown as string[][] | undefined) ?? [];
    salvas[id] = {
      id: x.id,
      data: x.data,
      lidoEm: x.lidoEm,
      ok: x.ok,
      erro: x.erro,
      pedidosCabecalho: (x.cabecalho as unknown as Record<string, string> | undefined)?.pedidos ?? '',
      pedidos: linhas.map((p) => ({ ordem: p[ix('Ordem')] ?? '', pedido: p[ix('Pedido')] ?? '', nf: p[ix('NF')] ?? '', valor: p[ix('Valor Pedido')] ?? '' })),
    };
    convertidas++;
  }
  return convertidas;
}

async function main() {
  const args = process.argv.slice(2);
  // Sem datas: ontem e hoje (pega rotas que entraram depois da última leitura; já lidas são puladas).
  const de = valor(args, '--de') ?? new Date(Date.parse(`${hoje()}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const ate = valor(args, '--ate') ?? (valor(args, '--de') ?? hoje());
  const refazer = args.includes('--refazer');
  const previa = args.includes('--previa');
  const soGravar = args.includes('--so-gravar');
  // --completar (nome antigo: --so-custo): relê só o que falta (custo ou código do cliente) dos romaneios já lidos.
  const soCusto = args.includes('--completar') || args.includes('--so-custo');
  const novos = args.includes('--novos');
  const automatico = args.includes('--automatico') || args.includes('--testar-login') || !!process.env.CI;
  if (![de, ate].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) || de > ate) throw new Error('Datas inválidas (use AAAA-MM-DD).');

  // IDs de carga do período, direto do banco.
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  // Compilação dos romaneios antigos (parametros_frete.dias_detalhe, migração 0055): junto da captura de 15 min
  // (uma consulta pequena quando não há nada) ou sozinha com --compilar. Erro aqui não impede a captura.
  if (novos || args.includes('--compilar')) {
    try {
      const c = await compilarTransportadoras(sb);
      if (c.compilados || c.leiturasApagadas || args.includes('--compilar'))
        console.log(c.corte ? `Compilação (antes de ${c.corte}): ${c.compilados} romaneio(s) compilado(s), ${c.leiturasApagadas} leitura(s) antiga(s) apagada(s).` : 'Compilação: migração 0055 ainda não aplicada.');
    } catch (e) {
      console.log(`Compilação falhou (a captura segue): ${(e as Error).message}`);
    }
    if (args.includes('--compilar')) return;
  }
  const ids: { id: string; data: string }[] = [];
  for (let p = 0; ; p++) {
    const { data, error } = await sb.from('entregas').select('data,id_carga').gte('data', de).lte('data', ate).order('data').order('id_carga').range(p * 1000, p * 1000 + 999);
    if (error) throw new Error(error.message);
    ids.push(...data.filter((x) => /^\d+$/.test(x.id_carga)).map((x) => ({ id: x.id_carga as string, data: x.data as string })));
    if (data.length < 1000) break;
  }
  // Dias que ainda não estão no banco (ex.: hoje, antes do corte das 22h): IDs da planilha Google.
  const noBanco = new Set(ids.map((x) => x.data));
  const faltam: string[] = [];
  for (let d = de; d <= ate; d = new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) if (!noBanco.has(d)) faltam.push(d);
  // --ids: romaneios avulsos (ex.: conferir IDs candidatos de um ID repetido, regra 49), com a data de --de.
  const avulsos = valor(args, '--ids');
  if (faltam.length && !avulsos) {
    const { bytes, encontrados } = await planilhaDosDias(faltam);
    if (encontrados.length) {
      const doGoogle = lerPlanilha(bytes).entregas.filter((e) => /^\d+$/.test(e.idCarga));
      const vistos = new Set<string>();
      for (const e of doGoogle) if (!vistos.has(e.idCarga)) (vistos.add(e.idCarga), ids.push({ id: e.idCarga, data: e.data }));
      console.log(`${encontrados.length} dia(s) ainda fora do banco: IDs lidos da planilha Google.`);
    }
  }

  if (avulsos) {
    ids.length = 0;
    for (const id of avulsos.split(',').map((x) => x.trim()).filter((x) => /^\d+$/.test(x))) ids.push({ id, data: de });
  }

  mkdirSync(PASTA, { recursive: true });
  const salvas: Record<string, Leitura> = existsSync(ARQUIVO) ? JSON.parse(readFileSync(ARQUIVO, 'utf8')) : {};
  const salvar = () => writeFileSync(ARQUIVO, JSON.stringify(salvas, null, 1));
  const convertidas = enxugar(salvas);
  if (convertidas) {
    salvar();
    console.log(`${convertidas} romaneio(s) do primeiro teste convertidos para o formato enxuto (dados de clientes apagados do arquivo).`);
  }

    // --testar-login: abre SEMPRE um romaneio (mesmo já lido), só para provar o login; não grava no banco.
  const testarLogin = args.includes('--testar-login');
  // --novos: romaneios do período que ainda não têm o custo congelado (custos_romaneio).
  const congelados = new Set<string>();
  if (novos) {
    for (let p = 0; ; p++) {
      const { data, error } = await sb.from('custos_romaneio').select('data,id_carga').gte('data', de).lte('data', ate).order('data').order('id_carga').range(p * 1000, p * 1000 + 999);
      if (error) throw new Error(error.message);
      for (const c of data ?? []) congelados.add(`${c.data}|${c.id_carga}`);
      if ((data ?? []).length < 1000) break;
    }
  }
  const fila = testarLogin
    ? ids.slice(-1)
    : soGravar
    ? []
    : novos
      ? ids.filter((x) => !congelados.has(`${x.data}|${x.id}`))
      : soCusto
      ? ids.filter((x) => salvas[x.id]?.ok && incompleto(salvas[x.id]))
      : ids.filter((x) => refazer || !salvas[x.id]?.ok);
  console.log(`Período ${de} a ${ate}: ${ids.length} ID(s) de carga, ${fila.length} para ler no Fusion.`);
  if (args.includes('--listar')) return; // --listar: só mostra a contagem, sem abrir o navegador

  if (testarLogin) {
    if (!fila.length) throw new Error('Nenhum ID de carga no período para testar (use --de com um dia que tenha operação).');
    if (!process.env.FUSION_USUARIO || !process.env.FUSION_SENHA) throw new Error('FUSION_USUARIO e FUSION_SENHA não estão no .env.local.');
    await lerFusion(fila, salvas, salvar, true);
    console.log(salvas[fila[0].id]?.ok ? 'LOGIN AUTOMÁTICO OK: o relatório abriu sem a sessão salva. Pode cadastrar os segredos no GitHub.' : 'O relatório não abriu: avise o Claude.');
    return;
  }
  if (fila.length) await lerFusion(fila, salvas, salvar, automatico, soCusto);
  const faltando = ids.filter((x) => salvas[x.id]?.ok && incompleto(salvas[x.id])).length;
  if (faltando) console.log(`${faltando} romaneio(s) lidos ainda sem o custo, o código do cliente ou o tipo de pagamento: rode de novo com --completar (mesmas datas).`);

  // Gravação no banco: todos os romaneios do período já lidos (a importação grava só o que mudou).
  // --novos grava só o que acabou de ler (os demais ficam para as leituras completas).
  const daFila = new Set(fila.map((x) => x.id));
  const romaneios: RomaneioLido[] = ids
    .filter((x) => !novos || daFila.has(x.id))
    .map((x) => salvas[x.id])
    .filter((x): x is Leitura => !!x?.ok)
    .map((x) => ({
      id: x.id,
      data: x.data,
      pedidosCabecalho: x.pedidosCabecalho ? Number(x.pedidosCabecalho) : null,
      custo: x.custo ? numero(x.custo) : null,
      lidoEm: x.lidoEm,
      cabecalho: x.cabecalho,
      pedidos: (x.pedidos ?? []).map((p) => ({ ordem: p.ordem ? Number(p.ordem) : null, pedido: p.pedido.trim(), nf: p.nf.trim(), valor: numero(p.valor), cliente: p.cliente || null, pagamento: p.pagamento || null })),
    }));
  if (!romaneios.length) return;
  const { data: perfis } = await sb.from('perfis').select('id').eq('papel', 'admin').eq('ativo', true).limit(1);
  if (!perfis?.[0]) throw new Error('Nenhum admin ativo para registrar a importação.');
  const r = await importarRomaneios(sb, romaneios, { usuarioId: perfis[0].id, arquivoNome: `Fusion DMS romaneios ${de} a ${ate}`, previa });
  console.log(
    `${previa ? '[PRÉVIA] ' : ''}Banco: ${romaneios.length} romaneio(s), ${r.lidas} pedido(s): ${r.novas} novo(s), ${r.alteradas} alterado(s), ${r.removidas} removido(s) (saíram do romaneio), ${r.iguais} igual(is) · custos: ${r.custos.novos} congelado(s) agora, ${r.custos.alterados} alterado(s) pelo Fusion (vale o congelado) · veículo/equipe: ${r.cabecalhos} gravado(s) · código do cliente preenchido em ${r.clientesPreenchidos} pedido(s) · avisos: ${r.avisos.length}`,
  );
  for (const a of r.avisos.filter((x) => x.tipo !== 'informativo').slice(0, 30)) console.log(`  aviso: ${a.mensagem}`);
  const foraDoBanco = r.avisos.filter((x) => x.tipo === 'informativo' && /sem operação no banco/.test(x.mensagem)).length;
  const diferentes = r.avisos.filter((x) => x.tipo === 'informativo' && /vale a planilha/.test(x.mensagem)).length;
  if (foraDoBanco) console.log(`  ${foraDoBanco} romaneio(s) de dia ainda fora do banco (o dia entra no corte das 22h).`);
  if (diferentes) console.log(`  ${diferentes} romaneio(s) com nº de linhas diferente da planilha (só registro: os números vêm da planilha).`);
}

async function lerFusion(fila: { id: string; data: string }[], salvas: Record<string, Leitura>, salvar: () => void, automatico: boolean, soCusto = false) {
  const browser = await puppeteer.launch({
    executablePath: navegador(),
    headless: automatico,
    // --testar-login: perfil limpo (sem a sessão salva), para testar o login automático de verdade.
    userDataDir: process.argv.includes('--testar-login') ? resolve(PASTA, `perfil-teste-${Date.now()}`) : PERFIL,
    defaultViewport: automatico ? { width: 1366, height: 900 } : null,
    args: ['--no-first-run', '--no-default-browser-check', ...(process.env.CI ? ['--no-sandbox', '--disable-dev-shm-usage'] : [])],
  });
  // Ctrl+C: salva o progresso e fecha o navegador antes de sair (amanhã continua de onde parou).
  process.once('SIGINT', () => {
    salvar();
    console.log('\nInterrompido. Progresso salvo: rode o mesmo comando de novo para continuar.');
    browser.close().finally(() => process.exit(130));
  });
  try {
    const page = (await browser.pages())[0] ?? (await browser.newPage());
    type Extraido = { temRelatorio: boolean; pedidosCabecalho: string; custo: string; cabecalho: CabecalhoRomaneio; pedidos: PedidoTexto[] };
    const ler = async (id: string) => {
      await page.goto(URL_RELATORIO(id), { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForNetworkIdle({ idleTime: 500, timeout: 15000 }).catch(() => undefined);
      return (await page.evaluate(EXTRAIR)) as Extraido;
    };

    // 1. Sessão: testa o primeiro relatório; se não abrir, faz o login (automático ou na janela).
    let teste = await ler(fila[0].id);
    if (!teste.temRelatorio && process.env.FUSION_USUARIO && process.env.FUSION_SENHA) {
      console.log('Sessão do Fusion não está aberta: tentando o login automático...');
      await loginAutomatico(page);
      teste = await ler(fila[0].id);
      if (!teste.temRelatorio) console.log('   O login automático não abriu o relatório. Estrutura do formulário anotada em dados-locais/fusion/login-formulario.json.');
    }
    if (!teste.temRelatorio && automatico) throw new Error('Não foi possível entrar no Fusion no modo automático (confira FUSION_USUARIO/FUSION_SENHA).');
    while (!teste.temRelatorio) {
      await page.goto('https://fusiondms.com.br/', { waitUntil: 'domcontentloaded' }).catch(() => undefined);
      await anotarFormulario(page);
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      await rl.question('\n>> Faça o login no Fusion na janela do navegador que abriu. Depois aperte Enter aqui. ');
      rl.close();
      teste = await ler(fila[0].id);
      if (!teste.temRelatorio) console.log('   O relatório ainda não abriu (login não concluído?). Tente de novo.');
    }
    console.log('Sessão do Fusion ok. Lendo os relatórios...');

    // 2. Um relatório por ID, com pausa entre eles.
    let ok = 0, vazios = 0, falhas = 0;
    for (const [i, x] of fila.entries()) {
      try {
        const r = i === 0 ? teste : await ler(x.id);
        if (!r.temRelatorio) throw new Error('relatório não abriu (sessão expirou?)');
        // Leitura nova inteira, também na passada de complemento (--completar): a página já foi aberta, e a
        // leitura antiga do arquivo local pode estar desatualizada (o robô do GitHub pode ter removido pedidos
        // que saíram do romaneio depois). Romaneio lido sem nenhum pedido não remove nada do banco.
        salvas[x.id] = { id: x.id, data: x.data, lidoEm: new Date().toISOString(), ok: true, pedidosCabecalho: r.pedidosCabecalho, custo: r.custo, cabecalho: r.cabecalho, clienteLido: true, pagamentoLido: true, pedidos: r.pedidos };
        if (r.pedidos.length) ok++;
        else vazios++;
      } catch (e) {
        falhas++;
        // Na passada de complemento, uma falha não apaga a leitura boa dos pedidos.
        if (!soCusto) salvas[x.id] = { id: x.id, data: x.data, lidoEm: new Date().toISOString(), ok: false, erro: (e as Error).message };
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
  } finally {
    salvar();
    await browser.close();
  }
}

type Pagina = Awaited<ReturnType<Awaited<ReturnType<typeof puppeteer.launch>>['newPage']>>;

/**
 * Estrutura do formulário de login: tipo, nome, id, placeholder e rótulo de cada campo e o texto dos
 * botões. NUNCA o valor digitado. Serve para ajustar o login automático sem acesso ao Fusion.
 */
const ESTRUTURA = `(() => Array.from(document.querySelectorAll('input, button, select, a, [onclick], [role=button]')).map((el) => ({
  tag: el.tagName.toLowerCase(),
  tipo: el.getAttribute('type') || '',
  nome: el.getAttribute('name') || '',
  id: el.id || '',
  classe: (el.getAttribute('class') || '').slice(0, 80),
  placeholder: el.getAttribute('placeholder') || '',
  rotulo: (el.labels && el.labels[0] ? el.labels[0].innerText : '').trim().slice(0, 60),
  texto: el.tagName === 'INPUT' ? (el.type === 'submit' || el.type === 'button' ? el.value : '') : (el.innerText || '').trim().slice(0, 40),
  onclick: el.hasAttribute('onclick'),
  visivel: !!(el.offsetWidth || el.offsetHeight),
})).filter((x) => x.visivel || x.tag === 'input'))()`;

/** Texto curto das mensagens visíveis na tela (erro de login etc.), para diagnóstico. Nunca valores de campos. */
const MENSAGENS = `(() => Array.from(document.querySelectorAll('.alert, .error, .erro, .toast, .swal2-popup, .modal.show, .help-block, .invalid-feedback, [role=alert]'))
  .filter((el) => el.offsetWidth || el.offsetHeight)
  .map((el) => (el.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 160))
  .filter(Boolean))()`;

async function anotarFormulario(page: Pagina) {
  try {
    await page.waitForSelector('input[type=password]', { timeout: 20000 });
    const campos = await page.evaluate(ESTRUTURA);
    writeFileSync(resolve(PASTA, 'login-formulario.json'), JSON.stringify({ url: page.url().split('?')[0], campos }, null, 1));
  } catch {
    /* sem formulário visível: nada a anotar */
  }
}

/**
 * Login automático na tela https://fusiondms.com.br/login.html (estrutura anotada em 19/11/2026: campos
 * #user_login e #exampleInputPassword1, sem <form> e com botões comuns, que funcionam por JavaScript).
 * Preenche usuário e senha, tenta Enter e, se a tela de login continuar, clica no botão de entrar.
 * Anota em login-diagnostico.json o que aconteceu (endereço e mensagens da tela), nunca o que foi digitado.
 */
async function loginAutomatico(page: Pagina) {
  await page.goto('https://fusiondms.com.br/login.html', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => undefined);
  await anotarFormulario(page);
  const senha = await page.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => null);
  if (!senha) {
    writeFileSync(resolve(PASTA, 'login-diagnostico.json'), JSON.stringify({ etapa: 'campo de senha não apareceu', url: page.url().split('?')[0] }, null, 1));
    return;
  }
  const naTelaDeLogin = async () => !!(await page.$('input[type=password]').then((el) => el?.isVisible()).catch(() => false));
  const diagnostico: Record<string, unknown> = {};
  const usuarioDireto = await page.$('#user_login');
  if (usuarioDireto) {
    // Limpa os dois campos (navegador pode ter preenchido algo) e digita.
    await page.evaluate(`(() => { for (const el of document.querySelectorAll('#user_login, input[type=password]')) el.value = ''; })()`);
    await usuarioDireto.click();
    await usuarioDireto.type(process.env.FUSION_USUARIO!, { delay: 30 });
    await senha.click();
    await senha.type(process.env.FUSION_SENHA!, { delay: 30 });
    // Confere só o TAMANHO do que ficou nos campos (máscaras ou scripts da página podem apagar o que foi digitado).
    diagnostico.camposPreenchidos = await page.evaluate(
      `(() => ({ usuario: (document.querySelector('#user_login') || {}).value?.length ?? 0, senha: (document.querySelector('input[type=password]') || {}).value?.length ?? 0 }))()`,
    );
    diagnostico.tamanhosEsperados = { usuario: process.env.FUSION_USUARIO!.length, senha: process.env.FUSION_SENHA!.length };
    await Promise.all([page.waitForNavigation({ timeout: 8000 }).catch(() => undefined), senha.press('Enter')]);
    await page.waitForNetworkIdle({ idleTime: 800, timeout: 10000 }).catch(() => undefined);
    diagnostico.depoisDoEnter = { url: page.url().split('?')[0], aindaNoLogin: await naTelaDeLogin() };
    if (await naTelaDeLogin()) {
      // Botão de entrar: texto "Entrar"/"Acessar"/"Login" (não o "Entrar com nsApps"); senão o 1º botão visível
      // depois do campo de senha que não seja o do nsApps.
      const clicou = await page.evaluate(`(() => {
        const pw = document.querySelector('input[type=password]');
        const vis = (el) => !!(el.offsetWidth || el.offsetHeight);
        const txt = (el) => ((el.tagName === 'INPUT' ? el.value : el.innerText) || '').replace(/\\s+/g, ' ').trim();
        const todos = Array.from(document.querySelectorAll('button, a, input[type=submit], input[type=button], [role=button], [onclick]')).filter(vis);
        const semNs = todos.filter((el) => !/nsapps/i.test(txt(el)));
        let alvo = semNs.find((el) => /^(entrar|acessar|login|logar|entrar no sistema)$/i.test(txt(el)));
        if (!alvo) alvo = semNs.find((el) => (el.tagName === 'BUTTON' || el.tagName === 'INPUT') && (pw.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));
        if (!alvo) return '';
        alvo.click();
        return (alvo.tagName + ' ' + txt(alvo)).slice(0, 40);
      })()`);
      diagnostico.cliqueNoBotao = clicou || 'nenhum botão encontrado';
      await page.waitForNavigation({ timeout: 15000 }).catch(() => undefined);
      await page.waitForNetworkIdle({ idleTime: 800, timeout: 15000 }).catch(() => undefined);
    }
    diagnostico.final = { url: page.url().split('?')[0], aindaNoLogin: await naTelaDeLogin(), mensagens: await page.evaluate(MENSAGENS).catch(() => []) };
    writeFileSync(resolve(PASTA, 'login-diagnostico.json'), JSON.stringify(diagnostico, null, 1));
    return;
  }
  // Campo de usuário: o último campo de texto visível antes da senha, no mesmo formulário.
  const marcado = await page.evaluate(`(() => {
    const pw = document.querySelector('input[type=password]');
    const escopo = pw.form || document;
    const campos = Array.from(escopo.querySelectorAll('input')).filter((el) => ['text', 'email', 'tel', ''].includes(el.getAttribute('type') || '') && (el.offsetWidth || el.offsetHeight));
    const antes = campos.filter((el) => el.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING);
    const alvo = antes[antes.length - 1] || campos[0];
    if (!alvo) return false;
    alvo.setAttribute('data-robo-usuario', '1');
    return true;
  })()`);
  if (!marcado) return;
  await page.type('[data-robo-usuario="1"]', process.env.FUSION_USUARIO!, { delay: 20 });
  await senha.type(process.env.FUSION_SENHA!, { delay: 20 });
  await Promise.all([page.waitForNavigation({ timeout: 30000 }).catch(() => undefined), senha.press('Enter')]);
  await page.waitForNetworkIdle({ idleTime: 800, timeout: 20000 }).catch(() => undefined);
}

main().catch((e) => {
  console.error(`\nFalha: ${(e as Error).message}`);
  process.exitCode = 1;
});
