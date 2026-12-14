import 'server-only';
import { sessaoSig, sigConfigurado } from '@/lib/comum/sig2000';
import { supabaseAdmin } from '@/lib/supabase/servidor';
import { clienteNoSig, comLimite, type ClienteSig } from './consultas';
import type { Solicitacao } from './tipos';

/**
 * Baixa automática no SIG (14/12/2026, migração 0059): para cada solicitação aprovada, procura o CNPJ/CPF no SIG2000.
 * Cliente cadastrado no SIG a partir do dia em que a solicitação foi aberta = é o cadastro dela: grava o código e passa
 * para "Cadastrada no SIG" (_cli_marcar_cadastrado_auto, com a chave secreta; a função confere a etapa de novo).
 * Cadastro mais antigo = o cliente já existia (reativação, outra filial do sistema): não marca; a tela mostra o código
 * para o cadastro conferir e marcar à mão.
 * Roda ao abrir a lista (cadastro e consulta) e o detalhe. Erro ou demora do SIG não trava a tela.
 */

export interface ResultadoSig {
  /** Marcada agora como cadastrada no SIG. */
  marcada: boolean;
  /** Cliente achado com cadastro anterior à solicitação. */
  existente: ClienteSig | null;
  erro: string;
}

/** Dia (AAAA-MM-DD) no fuso de São Paulo. */
const diaSP = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

export async function conferirNoSig(sols: Solicitacao[], limiteMs = 8_000): Promise<Map<string, ResultadoSig>> {
  const saida = new Map<string, ResultadoSig>();
  const aprovadas = sols.filter((x) => x.etapa === 'aprovada').slice(0, 30);
  if (!aprovadas.length || !sigConfigurado() || !process.env.SUPABASE_SECRET_KEY) return saida;
  try {
    await comLimite(
      (async () => {
        const sig = await sessaoSig();
        const adm = supabaseAdmin();
        for (const x of aprovadas) {
          const achado = await clienteNoSig(x.doc, sig);
          if (achado && achado.cadastro && achado.cadastro >= diaSP(x.criadaEm)) {
            const { data, error } = await adm.rpc('_cli_marcar_cadastrado_auto', { p_id: x.id, p_codigo_sig: achado.codigo });
            saida.set(x.id, { marcada: !error && data === true, existente: null, erro: error ? error.message : '' });
          } else {
            saida.set(x.id, { marcada: false, existente: achado, erro: '' });
          }
        }
      })(),
      limiteMs,
    );
  } catch (e) {
    const erro = e instanceof Error ? e.message : 'O SIG2000 não respondeu.';
    for (const x of aprovadas) if (!saida.has(x.id)) saida.set(x.id, { marcada: false, existente: null, erro });
  }
  return saida;
}
