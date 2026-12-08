/**
 * Robô do Mapa de pallets (GitHub Actions, de hora em hora das 7h às 19h, 08/12/2026): lê do WMS o mapa de endereços
 * dos três galpões (produto, lote, saldo e empenho de cada endereço, térreo e aéreos) e troca a cópia do banco
 * (est_wms_posicoes, est_wms_mapas). Só leitura no WMS. A mesma leitura do botão "Atualizar do WMS" da tela.
 *
 * Uso: npx tsx --env-file=.env.local scripts/estoque/wms-mapa.ts [85] [101] [661]
 */
import { createClient } from '@supabase/supabase-js';
import { atualizarMapa } from '../../src/lib/estoque/palletsBanco';
import { GALPOES, ehGalpao } from '../../src/lib/estoque/picking';

async function main() {
  const pedidos = process.argv.slice(2).map(Number).filter(ehGalpao);
  const galpoes = pedidos.length ? pedidos : [...GALPOES];
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  let falhas = 0;
  for (const g of galpoes) {
    const ini = Date.now();
    try {
      const m = await atualizarMapa(sb, g, 'robô (de hora em hora)', 'robo');
      console.log(`GP ${g}: ${m.resumo.enderecos} endereços, ${m.resumo.ocupados} ocupados, em ${Math.round((Date.now() - ini) / 1000)} s.`);
    } catch (e) {
      falhas++;
      console.error(`GP ${g}: erro: ${e instanceof Error ? e.message : e}`);
    }
  }
  if (falhas) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
