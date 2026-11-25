/**
 * Planilha Google de devoluções (item 66): grava no banco as devoluções da aba BASE DEV-REENT (e o catálogo
 * MOTIVOS RETORNOS) pela MESMA importação do upload: só o que é novo ou mudou, com antes/depois. Sem mudança,
 * não registra nada. Substitui a importação manual do Excel de devoluções.
 *
 * Uso:
 *   npm run devolucoes
 *   npm run devolucoes -- --previa      (só mostra o que mudaria)
 *
 * Nada de nome de pessoa ou cliente é impresso (roda no GitHub Actions): só datas, NFs e quantidades.
 */
import { existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { gravarImportacao, planejarImportacao } from '../../src/lib/monitoramento/importacao/gravar';
import { idPlanilhaDevolucoes, lerPlanilhaDevolucoes } from '../../src/lib/monitoramento/google/planilha-devolucoes';
import { lerPlanilha } from '../../src/lib/monitoramento/importacao/parser';
import { conferirDevolucoes, textoDivergencia } from '../../src/lib/monitoramento/dados/conferencia-devolucoes';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');

/** Campos com nome de pessoa/cliente ou texto livre: no log, só "alterado". */
const PESSOAIS = /^(cliente|motorista|ajudantes|conferente|rca|observacao)$/;

async function main() {
  if (!idPlanilhaDevolucoes()) {
    console.log('GOOGLE_PLANILHA_DEVOLUCOES_ID não configurado: planilha de devoluções não lida.');
    return;
  }
  const previa = process.argv.includes('--previa');
  const lido = await lerPlanilhaDevolucoes();
  console.log(`Planilha de devoluções: aba "${lido.abas.devolucoes}" com ${lido.linhas} linha(s)${lido.abas.motivos ? `, catálogo "${lido.abas.motivos}"` : ', sem catálogo de motivos'}.`);

  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const { data: perfis, error } = await sb.from('perfis').select('id').eq('papel', 'admin').eq('ativo', true).limit(1);
  if (error) throw new Error(error.message);
  if (!perfis?.[0]) throw new Error('Nenhum admin ativo para registrar a importação.');

  const nome = 'Google Sheets DEVOLUÇÕES (BASE DEV-REENT)';
  const r = previa
    ? await planejarImportacao(sb, lido.bytes)
    : await gravarImportacao(sb, { arquivo: lido.bytes, arquivoNome: nome, usuarioId: perfis[0].id, origem: 'google_sheets', podeAtualizarMotivos: true, registrarSemMudanca: false });

  const d = r.contagem.devolucoes;
  console.log(
    `${previa ? '[PRÉVIA] ' : ''}Devoluções: ${d.lidas} lida(s) (${r.datas.primeira ?? '—'} a ${r.datas.ultima ?? '—'}) · ${d.novas} nova(s), ${d.alteradas} alterada(s), ${d.iguais} igual(is) · ` +
      `catálogo: ${r.motivos.length} motivo(s) · rejeitadas: ${r.contagem.rejeitadas}`,
  );
  const alteradas = r.alteracoes.filter((a) => a.tabela === 'devolucoes');
  const chavesAlt = new Set(alteradas.map((a) => a.chave));
  const novas = r.gravar.devolucoes.filter((l) => !chavesAlt.has(`${l.data} | NF ${l.nf}`));
  const porDia = new Map<string, number>();
  for (const l of novas) porDia.set(String(l.data), (porDia.get(String(l.data)) ?? 0) + 1);
  for (const [dia, n] of [...porDia].sort()) console.log(`  nova(s)   ${dia}: ${n} NF(s)`);
  for (const a of alteradas.slice(0, 80)) {
    const campos = a.campos.map((c) => (PESSOAIS.test(c.campo) ? `${c.campo} (alterado)` : `${c.campo} ${String(c.antes ?? '—')}→${String(c.depois ?? '—')}`));
    console.log(`  alterada  ${a.chave} · ${campos.join(', ')}`);
  }
  if (alteradas.length > 80) console.log(`  ... e mais ${alteradas.length - 80} alterada(s)`);
  const tipos = new Map<string, number>();
  for (const a of r.avisos) tipos.set(a.tipo, (tipos.get(a.tipo) ?? 0) + 1);
  if (tipos.size) console.log(`  avisos: ${[...tipos].map(([t, n]) => `${t} ${n}`).join(', ')}`);
  // A importação não apaga nada: NF que está no banco e sumiu da planilha só é apontada aqui (para conferir).
  const naPlanilha = new Set(lerPlanilha(lido.bytes).devolucoes.map((x) => `${x.data}|${x.nf}`));
  const soNoBanco: string[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error: e } = await sb.from('devolucoes').select('data,nf').order('id').range(de, de + 999);
    if (e) throw new Error(e.message);
    for (const x of data ?? []) if (!naPlanilha.has(`${x.data}|${x.nf}`)) soNoBanco.push(`${x.data} NF ${x.nf}`);
    if ((data ?? []).length < 1000) break;
  }
  if (soNoBanco.length) console.log(`  no banco e não mais na planilha (mantidas): ${soNoBanco.length} · ${soNoBanco.slice(0, 20).join(', ')}`);
  // Regra 57: planilha do dia × base de devoluções nos últimos 7 dias (o mesmo cálculo do sino de notificações).
  const desde = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  const [ops, devsBanco] = await Promise.all([
    sb.from('entregas').select('data,rota,veiculo,cancelamento,reentrega').gte('data', desde).limit(1000),
    sb.from('devolucoes').select('data,tratativa,veiculo').gte('data', desde).limit(1000),
  ]);
  if (ops.error || devsBanco.error) throw new Error((ops.error ?? devsBanco.error)!.message);
  const div = conferirDevolucoes(ops.data ?? [], devsBanco.data ?? []);
  if (!div.length) console.log('  conferência com a planilha do dia (últimos 7 dias): tudo bate.');
  for (const x of div) console.log(`  NÃO BATE ${x.data}: ${textoDivergencia(x)}`);
  if (!previa && 'importacaoId' in r) console.log(r.importacaoId ? `Importação registrada: #${r.importacaoId}.` : 'Nada mudou: nada registrado.');
}

main().catch((e) => {
  console.error(`Falha na planilha de devoluções: ${(e as Error).message}`);
  process.exitCode = 1;
});
