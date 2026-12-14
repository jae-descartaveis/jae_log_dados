/**
 * Regra de guarda do Cadastro de Clientes (0062) pelo terminal, com a chave secreta do .env.local.
 *   npm run clientes-descarte -- --ensaio   mostra o que a rotina faria hoje, sem apagar nada
 *   npm run clientes-descarte               roda de verdade (a mesma rotina diária da Vercel)
 */
import { createClient } from '@supabase/supabase-js';
import { rodarDescarte } from '../../src/lib/clientes/descarte';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL, chave = process.env.SUPABASE_SECRET_KEY;
if (!url || !chave) throw new Error('Faltam NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY no .env.local.');
const ensaio = process.argv.includes('--ensaio');
rodarDescarte(createClient(url, chave, { auth: { persistSession: false } }), ensaio).then((r) => {
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.erros.length ? 1 : 0);
});
