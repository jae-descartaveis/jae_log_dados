/**
 * Robô do SIG2000, manutenção (docs/clientes/ROBO_SIG.md). O uso do dia a dia é pelo portal: botão "Preencher no SIG"
 * na solicitação aprovada, que abre o robô instalado no computador de quem clicou (public/robo-sig/).
 *
 *   npm run robo-sig -- --atualizar-enderecos   recarrega cli_sig_enderecos com os endereços dos clientes do SIG
 *                                               (bairro e cidade por CEP; ~2 minutos; rodar uma vez por mês)
 *   npm run robo-sig -- --atualizar-grupos      recarrega cli_sig_grupos: raiz de CNPJ e grupo dos clientes do SIG que estão
 *                                               num grupo (Grupo de Clientes diferente de 2 = VAGO); rodar junto com o de cima
 *   npm run robo-sig -- CAD-0012 --ensaio       mostra o plano que o portal entregaria (qualquer etapa)
 *   npm run robo-sig -- CAD-0012                preenche o SIG deste computador (SIG em Clientes 1/11, Inserir clicado)
 *
 * Usa a chave secreta do .env.local: só no computador de quem cuida do portal.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { sessaoSig } from '../../src/lib/comum/sig2000';
import { normal, type EnderecoSig } from '../../src/lib/clientes/planoSig';
import { planoDaSolicitacao } from '../../src/lib/clientes/roboSig';

const agora = () => new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const POR_PAGINA = 5000;

/** Lê os endereços dos clientes do SIG (empresa 1), agrupa por CEP + bairro + códigos e substitui a tabela. */
async function atualizarEnderecos(sb: SupabaseClient) {
  console.log(`[${agora()}] Lendo os endereços dos clientes no SIG...`);
  const sig = await sessaoSig();
  const grupos = new Map<string, EnderecoSig>();
  let lidos = 0;
  for (let pagina = 1; pagina < 500; pagina++) {
    const { linhas, brutas } = await sig.pagina('clientes_enderecos', { qtde: String(POR_PAGINA), pagina: String(pagina) });
    for (const l of linhas) {
      const bai = Number(l.BAI_COD);
      const cid = Number(l.CID_COD);
      const cep = String(l.CLI_CEP ?? '').replace(/\D/g, '');
      if (!bai || !cid || cep.length !== 8) continue;
      lidos++;
      const e = { cep, uf: String(l.CLI_EST ?? '').trim().toUpperCase(), bairro: normal(String(l.CLI_BAI ?? '')), bai, cid, rota: String(l.ROTA_COD ?? '').trim() };
      const k = `${e.cep}|${e.uf}|${e.bairro}|${e.bai}|${e.cid}|${e.rota}`;
      const g = grupos.get(k);
      if (g) g.qtd++;
      else grupos.set(k, { ...e, qtd: 1 });
    }
    if (brutas < POR_PAGINA) break;
  }
  const linhas = [...grupos.values()];
  if (linhas.length < 1000) throw new Error(`Só ${linhas.length} linha(s) lidas do SIG; tabela mantida como estava.`);
  const { error: e1 } = await sb.from('cli_sig_enderecos').delete().neq('cep', '');
  if (e1) throw new Error(`Banco: ${e1.message}`);
  for (let i = 0; i < linhas.length; i += 1000) {
    const { error } = await sb.from('cli_sig_enderecos').insert(linhas.slice(i, i + 1000));
    if (error) throw new Error(`Banco: ${error.message}`);
  }
  console.log(`[${agora()}] Tabela atualizada: ${lidos} endereço(s) de clientes em ${linhas.length} grupo(s).`);
}

/** Raiz de CNPJ (8 números) + grupo dos clientes do SIG (empresa 1) que estão num grupo; substitui a tabela (0070). */
async function atualizarGrupos(sb: SupabaseClient) {
  console.log(`[${agora()}] Lendo os grupos dos clientes no SIG...`);
  const sig = await sessaoSig();
  const linhas = new Map<string, { raiz: string; cliente: number; grupo: number }>();
  let lidos = 0;
  for (let pagina = 1; pagina < 500; pagina++) {
    const { linhas: ls, brutas } = await sig.pagina('clientes_buscar', { qtde: '1000', pagina: String(pagina) });
    for (const l of ls) {
      if (Number(l.EMP_COD) !== 1) continue;
      lidos++;
      const doc = String(l.CLI_CGCCPF ?? '').replace(/\D/g, '');
      const grupo = Number(l.GRUPO_CLI);
      const cliente = Number(l.CLI_COD);
      if (doc.length !== 14 || !grupo || grupo === 2 || !cliente) continue;
      linhas.set(`${doc.slice(0, 8)}|${cliente}`, { raiz: doc.slice(0, 8), cliente, grupo });
    }
    // A rota devolve cada cliente uma vez por empresa (6x): leva uns 5 minutos. Mostra o andamento.
    if (pagina % 10 === 0) console.log(`  página ${pagina}: ${lidos} cliente(s) da empresa 1, ${linhas.size} em grupo...`);
    if (brutas < 1000) break;
  }
  if (lidos < 1000) throw new Error(`Só ${lidos} cliente(s) lidos do SIG; tabela mantida como estava.`);
  const lista = [...linhas.values()];
  const { error: e1 } = await sb.from('cli_sig_grupos').delete().neq('raiz', '');
  if (e1) throw new Error(`Banco: ${e1.message}`);
  for (let i = 0; i < lista.length; i += 1000) {
    const { error } = await sb.from('cli_sig_grupos').insert(lista.slice(i, i + 1000));
    if (error) throw new Error(`Banco: ${error.message}`);
  }
  console.log(`[${agora()}] Tabela atualizada: ${lidos} cliente(s) lidos; ${lista.length} com CNPJ em algum grupo.`);
}

async function main() {
  const args = process.argv.slice(2);
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  if (args.includes('--atualizar-enderecos')) await atualizarEnderecos(sb);
  if (args.includes('--atualizar-grupos')) await atualizarGrupos(sb);

  const alvo = args.find((a) => !a.startsWith('--')) ?? '';
  const numero = Number(alvo.replace(/\D/g, ''));
  if (!numero) {
    if (!args.includes('--atualizar-enderecos') && !args.includes('--atualizar-grupos')) throw new Error('Informe o número da solicitação. Ex.: npm run robo-sig -- CAD-0012 --ensaio');
    return;
  }
  const ensaio = args.includes('--ensaio');
  const p = await planoDaSolicitacao(sb, { numero }, ensaio);
  console.log(`[${agora()}] ${p.codigo} · ${p.razao} · ${p.plano.length} campo(s) no plano.`);
  console.log(`  Bairro/cidade: ${p.fonteEndereco}.`);
  if (ensaio) {
    for (const i of p.plano) console.log(`  ${i.campo.padEnd(20)} ${i.valor.replace(/\r\n/g, ' | ')}`);
    console.log('Falta preencher à mão:');
    for (const x of p.pendentes) console.log(`  - ${x}`);
    console.log('Ensaio: nada foi digitado no SIG.');
    return;
  }

  const pasta = join(process.cwd(), 'dados-locais', 'clientes', 'robo');
  mkdirSync(pasta, { recursive: true });
  const arquivo = join(pasta, `plano-${p.codigo}.json`);
  writeFileSync(arquivo, JSON.stringify(p.plano, null, 2), 'utf8');
  const ps = join(process.cwd(), 'public', 'robo-sig', 'sig-tela.ps1');
  let saida: string;
  try {
    saida = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps, '-Modo', 'preencher', '-Plano', arquivo], { encoding: 'utf8', timeout: 180_000 });
  } catch (e) {
    saida = (e as { stdout?: string }).stdout ?? '';
    if (!saida) throw e;
  }
  const r = JSON.parse(saida) as { preenchidos?: { campo: string; ok: boolean; enviado?: string; lido?: string; erro?: string }[]; erro?: string };
  for (const x of r.preenchidos ?? []) console.log(`  ${x.ok ? 'ok      ' : 'CONFERIR'} ${x.campo.padEnd(20)} ${x.erro ?? `enviado "${x.enviado}", na tela "${x.lido}"`}`);
  if (r.erro) console.log(`Parou: ${r.erro}`);
  console.log('Falta preencher à mão:');
  for (const x of p.pendentes) console.log(`  - ${x}`);
  console.log('Confira a tela e SALVE no SIG.');
}

main().catch((e) => {
  console.error(`[${agora()}] ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
