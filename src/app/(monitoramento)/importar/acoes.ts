'use server';

import { revalidatePath } from 'next/cache';
import { gravarImportacao, planejarImportacao, type Plano } from '@/lib/monitoramento/importacao/gravar';
import { supabaseServidor, usuarioAtual } from '@/lib/supabase/servidor';

const LIMITE_MB = 15;

export type ResumoPrevia = Omit<Plano, 'gravar' | 'motivos'> & { motivos: number; arquivo: string; totalAlteracoes: number };
export type RespostaImportacao = { ok: true; resumo: ResumoPrevia; gravado: boolean } | { ok: false; erro: string };

async function lerArquivo(form: FormData): Promise<{ bytes: Uint8Array; nome: string } | string> {
  const f = form.get('arquivo');
  if (!(f instanceof File) || !f.size) return 'Selecione uma planilha .xlsx.';
  if (!/\.xlsx?$/i.test(f.name)) return 'Formato não suportado: envie um arquivo .xlsx.';
  if (f.size > LIMITE_MB * 1024 * 1024) return `Arquivo maior que ${LIMITE_MB} MB.`;
  return { bytes: new Uint8Array(await f.arrayBuffer()), nome: f.name };
}

const resumir = (p: Plano, arquivo: string): ResumoPrevia => ({
  avisos: p.avisos,
  contagem: p.contagem,
  datas: p.datas,
  motivos: p.motivos.length,
  alteracoes: p.alteracoes.slice(0, 200), // a lista completa fica gravada em `importacoes`
  totalAlteracoes: p.alteracoes.length,
  arquivo,
});

export async function importar(form: FormData): Promise<RespostaImportacao> {
  const usuario = await usuarioAtual();
  if (!usuario || usuario.papel === 'leitor') return { ok: false, erro: 'Seu perfil não tem permissão para importar.' };
  const arq = await lerArquivo(form);
  if (typeof arq === 'string') return { ok: false, erro: arq };
  const confirmar = form.get('confirmar') === '1';
  const sb = await supabaseServidor();
  try {
    if (!confirmar) {
      return { ok: true, gravado: false, resumo: resumir(await planejarImportacao(sb, arq.bytes), arq.nome) };
    }
    const r = await gravarImportacao(sb, {
      arquivo: arq.bytes,
      arquivoNome: arq.nome,
      usuarioId: usuario.id,
      origem: 'upload_xlsx',
      podeAtualizarMotivos: usuario.papel === 'admin',
    });
    revalidatePath('/dashboard');
    return { ok: true, gravado: true, resumo: resumir(r, arq.nome) };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Erro inesperado na importação.' };
  }
}
