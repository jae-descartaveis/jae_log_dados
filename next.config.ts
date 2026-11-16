import type { NextConfig } from 'next';

const config: NextConfig = {
  experimental: {
    // Upload de planilhas pela tela de importação (padrão do Next é 1 MB).
    serverActions: { bodySizeLimit: '16mb' },
  },
};

export default config;
