/**
 * Robô do Vendas (11/12/2026): coleta do SIG2000 para as tabelas vd_ (src/lib/vendas/coleta.ts).
 * Roda no GitHub Actions (.github/workflows/vendas-sig.yml) e pode rodar aqui.
 *
 * Uso:
 *   npm run vendas                                coleta do dia: faturado do mês até hoje, carteira, dias úteis, compactação
 *   npm run vendas -- --faturado=2026-12-01:2026-12-10   só relê o faturado desse período
 *   npm run vendas -- --historico=2025-01         histórico de clientes (novos e recuperados), mês a mês, desde esse mês
 *                                                 até o mês passado; demora (um dia por consulta ao SIG)
 */
import { createClient } from '@supabase/supabase-js';
import { hojeSP, somarDiasIso } from '../../src/lib/compras/coleta';
import { coletarVendas } from '../../src/lib/vendas/coleta';

const arg = (nome: string) => process.argv.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3);
const log = (m: string) => console.log(`[${new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })}] ${m}`);
const iso = /^\d{4}-\d{2}-\d{2}$/;

async function main() {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const hoje = hojeSP();
  const origem = process.env.GITHUB_ACTIONS ? 'github' : 'local';

  const fat = arg('faturado');
  if (fat) {
    const [de, ate] = fat.split(':');
    if (!iso.test(de) || !iso.test(ate ?? '')) throw new Error('Use --faturado=AAAA-MM-DD:AAAA-MM-DD');
    log(JSON.stringify(await coletarVendas(sb, { so: ['faturado'], de, ate, origem: `${origem} faturado`, log })));
    return;
  }

  const hist = arg('historico');
  if (hist) {
    if (!/^\d{4}-\d{2}$/.test(hist)) throw new Error('Use --historico=AAAA-MM');
    const fimMesPassado = somarDiasIso(`${hoje.slice(0, 7)}-01`, -1);
    let compactadas = 0;
    for (let de = `${hist}-01`; de <= fimMesPassado; de = `${somarDiasIso(de, 32).slice(0, 7)}-01`) {
      const ate = somarDiasIso(`${somarDiasIso(de, 32).slice(0, 7)}-01`, -1);
      log(`histórico: ${de} a ${ate}`);
      await coletarVendas(sb, { so: ['faturado'], de, ate, origem: `${origem} historico`, log });
      // Compacta a cada mês (o histórico mensal do mês já foi gravado): o detalhe de meses antigos nunca se acumula
      // no banco; ficam só o mês atual e os 2 anteriores.
      const { data, error } = await sb.rpc('vd_compactar', { p_hoje: hoje });
      if (error) throw new Error(error.message);
      compactadas += Number(data) || 0;
    }
    log(`histórico pronto; ${compactadas} linhas de detalhe antigo compactadas`);
    return;
  }

  const r = await coletarVendas(sb, { origem, log });
  log(`pronto em ${r.segundos}s: ${JSON.stringify(r)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
