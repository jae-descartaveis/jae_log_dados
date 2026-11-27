import { existsSync } from 'node:fs';
import type { NextRequest } from 'next/server';
import puppeteer from 'puppeteer-core';
import { decodificarConfig } from '@/lib/monitoramento/relatorios/config';
import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Navegador que "imprime" o relatório.
 * - Vercel: Chromium enxuto do pacote @sparticuz/chromium (não existe Edge/Chrome no servidor).
 * - Local: Edge/Chrome instalado (ou NAVEGADOR_PDF).
 */
async function abrirNavegador() {
  if (process.env.VERCEL) {
    const chromium = (await import('@sparticuz/chromium')).default;
    return puppeteer.launch({ executablePath: await chromium.executablePath(), headless: true, args: chromium.args });
  }
  const exe = caminhoNavegador();
  if (!exe) return null;
  return puppeteer.launch({ executablePath: exe, headless: true, args: ['--disable-gpu', '--no-first-run'] });
}

function caminhoNavegador(): string | null {
  const candidatos = [
    process.env.NAVEGADOR_PDF,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  return candidatos.find((c): c is string => !!c && existsSync(c)) ?? null;
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export async function GET(req: NextRequest) {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response('Não autorizado.', { status: 401 });

  const cfgTexto = req.nextUrl.searchParams.get('cfg') ?? '';
  const cfg = decodificarConfig(cfgTexto);
  if (!cfg || (!cfg.blocos.length && !cfg.detalhes.length)) return new Response('Relatório sem blocos ou rotas selecionados.', { status: 400 });

  const browser = await abrirNavegador();
  if (!browser) return new Response('Navegador para gerar PDF não encontrado. Defina NAVEGADOR_PDF no .env.local.', { status: 500 });

  const retrato = cfg.orientacao === 'retrato';
  const origem = req.nextUrl.origin;
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: retrato ? 718 : 1047, height: 900, deviceScaleFactor: 2 });
    // A página do relatório roda com a MESMA sessão do usuário: o RLS do banco continua valendo.
    await browser.setCookie(...req.cookies.getAll().map((c) => ({ name: c.name, value: c.value, domain: req.nextUrl.hostname, path: '/' })));
    await page.emulateMediaType('screen');
    // Tempos dentro do limite da função na Vercel (60 s), para devolver o erro em vez de a função ser derrubada.
    await page.goto(`${origem}/relatorio?cfg=${encodeURIComponent(cfgTexto)}`, { waitUntil: 'networkidle0', timeout: 40_000 });
    await page.waitForFunction(() => window.__relatorioPronto === true, { timeout: 15_000 });

    const pdf = await page.pdf({
      format: 'A4',
      landscape: !retrato,
      printBackground: true,
      margin: { top: '10mm', bottom: '14mm', left: '10mm', right: '10mm' },
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: `<div style="width:100%;padding:0 10mm;font-family:'Segoe UI',sans-serif;font-size:8px;color:#5C5B57;display:flex;justify-content:space-between">
        <span>JAE Descartáveis · uso interno · ${esc(cfg.titulo || 'Indicadores de Entregas')}</span>
        <span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span></div>`,
    });

    // Auditoria: quem gerou o quê (o arquivo em si não é guardado).
    const sb = await supabaseServidor();
    await sb.from('relatorios_gerados').insert({ usuario_id: usuario.id, configuracao: cfg });

    const carimbo = new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 16).replace(/[-: ]/g, '');
    return new Response(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="jae-relatorio-${carimbo}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    return new Response(`Falha ao gerar o PDF: ${e instanceof Error ? e.message : e}`, { status: 500 });
  } finally {
    await browser.close();
  }
}
