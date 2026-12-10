/**
 * Botão "Buscar agora" dos itens da NF-e (10/12/2026): atende os pedidos da tela (ag_nfe_pedidos). Roda NESTE
 * computador a cada 2 minutos (tarefa "JAE - NF-e pedidos da tela", seg-sex 7h-19h), porque a API de NF-e só
 * aceita conexões do Brasil e o servidor do site não a alcança. Fila vazia: sai sem escrever nada.
 * Regras em src/lib/agendamento/nfe.ts (atenderPedidosNfe).
 *
 * Uso: npx tsx scripts/agendamento/nfe-pedidos.ts
 */
import { loadEnvConfig } from '@next/env';
import { createClient } from '@supabase/supabase-js';
import { atenderPedidosNfe } from '../../src/lib/agendamento/nfe';

async function main() {
  loadEnvConfig(process.cwd(), true, { info() {}, error: console.error });
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const n = await atenderPedidosNfe(sb);
  if (n) console.log(`[${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}] ${n} pedido(s) da tela atendido(s).`);
}

main().catch((e) => {
  console.error(`[${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}] ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
