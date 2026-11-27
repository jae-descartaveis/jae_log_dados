import { codificarConfig, type ConfigRelatorio } from './config';

/** URL da pré-visualização (abre a página do relatório no navegador). */
export const urlPrevia = (cfg: ConfigRelatorio) => `/relatorio?cfg=${encodeURIComponent(codificarConfig(cfg))}`;

/** Gera o PDF no servidor e baixa. Lança erro com a mensagem do servidor. */
export async function baixarPdf(cfg: ConfigRelatorio): Promise<void> {
  const r = await fetch(`/api/monitoramento/relatorio/pdf?cfg=${encodeURIComponent(codificarConfig(cfg))}`);
  if (!r.ok) throw new Error(await r.text());
  const nome = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') ?? '')?.[1] ?? 'jae-relatorio.pdf';
  const blob = await r.blob();
  if (!blob.size || !/pdf/i.test(blob.type)) throw new Error('O servidor não devolveu um PDF. Tente de novo.');
  const url = URL.createObjectURL(blob);
  // Link no documento e liberação do arquivo só depois: alguns navegadores cancelam o download se o link não
  // estiver na página ou se o endereço for liberado no mesmo instante do clique.
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
