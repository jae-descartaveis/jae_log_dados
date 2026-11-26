/**
 * Robô do WMS (GitHub Actions, a cada 10 min no horário de recebimento): puxa início e fim da contagem das NFs
 * do dia e grava nas notas e nos recebimentos do Agendamento, mesmo sem nenhuma tela aberta.
 * Mesma regra e mesmo limite de uma consulta por minuto da rota /api/agendamento/wms (src/lib/agendamento/wms.ts).
 *
 * Uso: npx tsx --env-file=.env.local scripts/agendamento/wms-sincronizar.ts [AAAA-MM-DD] [--forcar]
 */
import { createClient } from '@supabase/supabase-js';
import { sincronizarWms } from '../../src/lib/agendamento/wms';

async function main() {
  const dia = process.argv.slice(2).find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const r = await sincronizarWms(sb, dia, { forcar: process.argv.includes('--forcar') });
  console.log(
    r.pulado
      ? `${dia}: consultado há menos de um minuto, nada a fazer.`
      : r.ok
        ? `${dia}: ${r.nfsWms} NF(s) no WMS, ${r.nfsCasadas} no agendamento, ${r.atualizadas} alteração(ões).`
        : `${dia}: erro: ${r.erro}`,
  );
  if (!r.ok) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
