import { codificarConfig, type ConfigRelatorio } from './config';

/** URL da pré-visualização (abre a página do relatório no navegador). */
export const urlPrevia = (cfg: ConfigRelatorio) => `/relatorio?cfg=${encodeURIComponent(codificarConfig(cfg))}`;

/** Gera o PDF no servidor e baixa. Lança erro com a mensagem do servidor. */
export async function baixarPdf(cfg: ConfigRelatorio): Promise<void> {
  const r = await fetch(`/api/monitoramento/relatorio/pdf?cfg=${encodeURIComponent(codificarConfig(cfg))}`);
  if (!r.ok) throw new Error(await r.text());
  const nome = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') ?? '')?.[1] ?? 'jae-relatorio.pdf';
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}
