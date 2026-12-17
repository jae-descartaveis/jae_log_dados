'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { ehFiscal, supabaseServidor, usuarioPortal } from '@/lib/supabase/servidor';

/**
 * Fiscal libera a solicitação de cadastro de cliente (0078): responde Pessoa e Tipo de contribuinte do SIG. O banco
 * confere de novo se quem chama é do Fiscal, grava no histórico e avisa o setor de cadastro.
 */
export async function liberarCadastroCliente(id: string, pessoa: string, contribuinte: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  try {
    const u = await usuarioPortal();
    if (!u || !ehFiscal(u)) return { ok: false, erro: 'Só o Fiscal libera o cadastro de cliente.' };
    const { error } = await (await supabaseServidor()).rpc('cli_fiscal_liberar', { p_id: id, p_pessoa: pessoa, p_contribuinte: contribuinte });
    if (error) return { ok: false, erro: error.message };
    // Agente de crédito: a análise feita na abertura não aprova sozinha enquanto está no Fiscal; roda de novo agora.
    if (process.env.SUPABASE_SECRET_KEY)
      after(async () => {
        const { analisarCredito } = await import('@/lib/clientes/credito/agente');
        await analisarCredito(id, 'automatica').catch(() => undefined);
      });
    revalidatePath('/fiscal/clientes', 'layout');
    revalidatePath('/clientes', 'layout');
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Erro inesperado.' };
  }
}
