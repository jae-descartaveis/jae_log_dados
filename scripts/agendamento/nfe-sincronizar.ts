/**
 * Robô da API de NF-e (GitHub Actions, a cada 30 min no horário comercial): lista as notas de entrada dos
 * últimos dias, grava as de fornecedor em ag_nfe e baixa o XML (itens) das que ainda não têm.
 * Regras em src/lib/agendamento/nfe.ts. Lê o .env.local pelo leitor do Next (o código de acesso tem "\$").
 *
 * Uso: npx tsx scripts/agendamento/nfe-sincronizar.ts [dias]            (padrão: 5 dias até hoje)
 *      npx tsx scripts/agendamento/nfe-sincronizar.ts AAAA-MM-DD AAAA-MM-DD   (período)
 *      --limite N: máximo de XMLs nesta execução (padrão 40; a API aceita 5 por minuto, ~12,5 s cada).
 */
import { loadEnvConfig } from '@next/env';
import { createClient } from '@supabase/supabase-js';
import { JANELA_DIAS, sincronizarNfe } from '../../src/lib/agendamento/nfe';
import { hojeSP, somarDias } from '../../src/lib/agendamento/regras';

async function main() {
  loadEnvConfig(process.cwd(), true, { info() {}, error: console.error });
  const args = process.argv.slice(2);
  const iLimite = args.indexOf('--limite');
  const limiteXml = iLimite >= 0 ? Number(args.splice(iLimite, 2)[1]) : undefined;
  const datas = args.filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
  const dias = Number(args.find((a) => /^\d+$/.test(a)) ?? JANELA_DIAS);
  const ate = datas[1] ?? datas[0] ?? hojeSP();
  const de = datas[0] && datas[1] ? datas[0] : somarDias(ate, -(dias - 1));
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const r = await sincronizarNfe(sb, { de, ate, origem: 'robo', limiteXml });
  console.log(
    r.ok
      ? `${de} a ${ate}: ${r.encontradas} nota(s) de fornecedor na API, ${r.novas} nova(s), ${r.xmls} XML(s) lido(s), ${r.erros} erro(s).`
      : `${de} a ${ate}: erro: ${r.erro}`,
  );
  if (!r.ok) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
