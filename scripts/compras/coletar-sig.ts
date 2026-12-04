/**
 * Robô do Compras (04/12/2026): coleta diária do SIG2000 para as tabelas cp_ (src/lib/compras/coleta.ts).
 * Roda no GitHub Actions (.github/workflows/compras-sig.yml) e pode rodar aqui.
 *
 * Uso:
 *   npm run compras                         coleta do dia (cadastro, estoque, fornecedores, pendentes, vendas dos
 *                                           últimos 7 dias, feriados, compactação)
 *   npm run compras -- --carga-inicial=2026-06-01
 *                                           antes da coleta do dia, carrega as vendas desde essa data, mês a mês
 *                                           (primeira vez: a média e a venda atípica usam 7 meses)
 *   npm run compras -- --vendas=2026-11-01:2026-11-30   só relê as vendas desse período
 */
import { createClient } from '@supabase/supabase-js';
import { coletarCompras, hojeSP, somarDiasIso } from '../../src/lib/compras/coleta';

const arg = (nome: string) => process.argv.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3);
const log = (m: string) => console.log(`[${new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })}] ${m}`);

async function main() {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const hoje = hojeSP();
  const origem = process.env.GITHUB_ACTIONS ? 'github' : 'local';

  const vendas = arg('vendas');
  if (vendas) {
    const [de, ate] = vendas.split(':');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate ?? '')) throw new Error('Use --vendas=AAAA-MM-DD:AAAA-MM-DD');
    log(JSON.stringify(await coletarCompras(sb, { so: ['vendas'], vendasDe: de, vendasAte: ate, origem: `${origem} vendas`, log })));
    return;
  }

  const carga = arg('carga-inicial');
  if (carga) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(carga)) throw new Error('Use --carga-inicial=AAAA-MM-DD');
    // Mês a mês, do primeiro dia do mês da data pedida até a semana passada (a coleta do dia cobre os últimos 7 dias).
    let de = `${carga.slice(0, 7)}-01`;
    const fim = somarDiasIso(hoje, -7);
    while (de <= fim) {
      const proximo = somarDiasIso(`${de.slice(0, 7)}-01`, 32).slice(0, 7) + '-01';
      const ate = somarDiasIso(proximo, -1) < fim ? somarDiasIso(proximo, -1) : fim;
      log(`carga inicial: vendas de ${de} a ${ate}`);
      await coletarCompras(sb, { so: ['vendas'], vendasDe: de, vendasAte: ate, origem: `${origem} carga inicial`, log });
      de = proximo;
    }
  }

  const r = await coletarCompras(sb, { origem, log });
  log(`pronto em ${r.segundos}s: ${JSON.stringify(r)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
