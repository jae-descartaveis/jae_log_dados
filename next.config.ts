import type { NextConfig } from 'next';

const config: NextConfig = {
  experimental: {
    // Upload de planilhas pela tela de importação (padrão do Next é 1 MB).
    // Na Vercel o limite do corpo da requisição é 4,5 MB (a planilha do dia tem ~0,2 MB).
    serverActions: { bodySizeLimit: '16mb' },
  },
  // Geração de PDF: o Chromium da Vercel (@sparticuz/chromium) e o puppeteer não podem ser empacotados.
  serverExternalPackages: ['@sparticuz/chromium', 'puppeteer-core'],
  // A chave é o caminho da ROTA: tem que acompanhar se a rota mudar de lugar (27/11/2026: estava no caminho antigo
  // /api/relatorio/pdf depois da reorganização por sistema, e o PDF parou de ser gerado na Vercel).
  outputFileTracingIncludes: {
    '/api/monitoramento/relatorio/pdf': ['./node_modules/@sparticuz/chromium/bin/**'],
  },
};

export default config;
