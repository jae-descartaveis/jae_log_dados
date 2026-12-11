'use client';

import { supabaseNavegador } from '@/lib/supabase/navegador';
import { BUCKET, MIME, extensao, problemaArquivo } from './tipos';

export interface ItemEnvio {
  documento: string;
  arquivo: File;
}

/**
 * Envia os arquivos direto do navegador ao Storage (bucket privado), um por vez, e registra cada um no banco
 * (cli_registrar_arquivo). Direto do navegador porque a Vercel não aceita corpo de requisição de 10 MB.
 * Se o registro falhar, apaga o arquivo enviado para não sobrar arquivo solto no bucket.
 * Devolve quantos foram enviados e o primeiro erro (vazio se tudo deu certo).
 */
export async function enviarArquivos(solicitacaoId: string, itens: ItemEnvio[], progresso?: (texto: string) => void): Promise<{ feitos: number; erro: string }> {
  const problema = itens.map((i) => problemaArquivo(i.arquivo)).find(Boolean);
  if (problema) return { feitos: 0, erro: problema };
  const sb = supabaseNavegador();
  let feitos = 0;
  for (const [n, { documento, arquivo }] of itens.entries()) {
    progresso?.(`Enviando arquivo ${n + 1} de ${itens.length}...`);
    const ext = extensao(arquivo.name);
    const caminho = `${solicitacaoId}/${crypto.randomUUID()}.${ext}`;
    const up = await sb.storage.from(BUCKET).upload(caminho, arquivo, { contentType: MIME[ext] ?? arquivo.type, upsert: false });
    if (up.error) return { feitos, erro: `"${arquivo.name}" não foi enviado: ${up.error.message}` };
    const reg = await sb.rpc('cli_registrar_arquivo', { p_id: solicitacaoId, p_documento: documento, p_nome: arquivo.name, p_caminho: caminho, p_tamanho: arquivo.size });
    if (reg.error) {
      await sb.storage.from(BUCKET).remove([caminho]);
      return { feitos, erro: reg.error.message };
    }
    feitos++;
  }
  return { feitos, erro: '' };
}
