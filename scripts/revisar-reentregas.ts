/**
 * Revisão das reentregas paradas (pedido de 23/11/2026, caso Sogras): para cada NF na MALHA FINA ou em
 * reentrega há mais de N dias sem nova saída, procura se o MESMO CLIENTE recebeu outra entrega depois
 * (outra NF, num romaneio do Fusion) em até X dias. Indício de que a mercadoria saiu junto com outro pedido,
 * ou foi refaturada; não é prova: a decisão é da equipe.
 *
 * Cliente = "Código ERP" do Fusion (pedidos.cliente_codigo). Código da NF parada:
 *  1. o da própria NF num romaneio (a saída original);
 *  2. senão, pelo nome do cliente na base de devoluções: o código de OUTRAS NFs do mesmo nome que estão
 *     no Fusion (só quando o nome leva a um código só).
 *
 * Uso: npm run revisar-reentregas [-- --dias-aberto 5 --janela 15]
 * Saída: dados-locais/revisao-reentregas.csv (fora do git). Nada é gravado no banco.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { ciclosNF, ultimaDataComDevolucoes } from '../src/lib/dados/reentregas';
import { chave } from '../src/lib/regras/normalizacao';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const arg = (n: string, padrao: number) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? Number(process.argv[i + 1]) : padrao;
};
const DIAS_ABERTO = arg('--dias-aberto', 5);
const JANELA = arg('--janela', 15);
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const dias = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000);
const fmt = (iso: string) => iso.split('-').reverse().join('/');
const moeda = (v: number | null) => (v === null ? '' : v.toFixed(2).replace('.', ','));

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
async function todas<T>(tabela: string, colunas: string): Promise<T[]> {
  const r: T[] = [];
  for (let p = 0; ; p++) {
    const { data, error } = await sb.from(tabela).select(colunas).order('data').order('id').range(p * 1000, p * 1000 + 999);
    if (error) throw new Error(`${tabela}: ${error.message}`);
    r.push(...(data as T[]));
    if (data.length < 1000) return r;
  }
}

type Dev = { data: string; nf: string; tratativa: 'CANCELAR' | 'REENTREGA' | null; cliente: string | null; rota: string | null; veiculo: string | null; motivo: string | null; valor_nf: number | null };
type Ped = { data: string; id_carga: string; ordem: number | null; pedido: string; nf: string; valor: number | null; cliente_codigo: string | null };
type Ent = { data: string; id_carga: string; rota: string; veiculo: string };

async function main() {
  const [dev, ped, ent] = await Promise.all([
    todas<Dev>('devolucoes', 'data,nf,tratativa,cliente,rota,veiculo,motivo,valor_nf'),
    todas<Ped>('pedidos', 'data,id_carga,ordem,pedido,nf,valor,cliente_codigo'),
    todas<Ent>('entregas', 'data,id_carga,rota,veiculo'),
  ]);
  const comCodigo = ped.filter((p) => p.cliente_codigo).length;
  console.log(`Pedidos no banco: ${ped.length} · com código do cliente: ${comCodigo}${comCodigo < ped.length ? ' (rode a passada --completar para preencher o histórico)' : ''}`);

  const op = new Map(ent.map((e) => [`${e.data}|${e.id_carga}`, e]));
  const saidas = ped.map((p) => ({ nf: p.nf, data: p.data, idCarga: p.id_carga, rota: op.get(`${p.data}|${p.id_carga}`)?.rota ?? '' }));
  const datasDev = [...new Set(dev.map((d) => d.data))].sort().map((data) => ({ data, devolucoes: 1 }));
  const devs = dev.map((d) => ({ ...d, valor: Number(d.valor_nf ?? 0), motivo: d.motivo ?? '', cliente: d.cliente ?? '', rota: d.rota ?? '', veiculo: d.veiculo ?? '', ajudantes: '', motorista: '' }));
  const ciclos = ciclosNF(devs as never, hoje, { saidas, ultimaDataDevolucoes: ultimaDataComDevolucoes(datasDev) });

  // Código do cliente: pela própria NF; senão, pelo nome do cliente (outras NFs do mesmo nome no Fusion).
  const codigoDaNF = new Map<string, string>();
  for (const p of ped) if (p.cliente_codigo) codigoDaNF.set(p.nf, p.cliente_codigo);
  const codigosDoNome = new Map<string, Set<string>>();
  for (const d of dev) {
    const c = codigoDaNF.get(d.nf);
    if (c && d.cliente) codigosDoNome.set(chave(d.cliente), (codigosDoNome.get(chave(d.cliente)) ?? new Set()).add(c));
  }
  const pedPorCodigo = new Map<string, Ped[]>();
  for (const p of ped) if (p.cliente_codigo) pedPorCodigo.set(p.cliente_codigo, [...(pedPorCodigo.get(p.cliente_codigo) ?? []), p]);

  const alvo = [...ciclos.values()].filter(
    (c) => c.malhaFina || (c.situacao === 'em_andamento' && !c.emRota && dias(c.tentativas.at(-1)!.data, hoje) > DIAS_ABERTO),
  );
  const linhas = ['situacao;nf;cliente (base de devolucoes);codigo_cliente;como_achou_codigo;valor_nf;ultima_tentativa;rota;placa;motivo;dias_parada;entregas_ao_mesmo_cliente_depois (data · romaneio · rota · NF · valor);mesmo_valor'];
  let semCodigo = 0, comEntregaDepois = 0, mesmoValor = 0;
  for (const c of alvo) {
    const ult = c.tentativas.at(-1)!;
    let codigo = codigoDaNF.get(c.nf) ?? '';
    let como = codigo ? 'pela NF' : '';
    if (!codigo) {
      const porNome = codigosDoNome.get(chave(c.cliente));
      if (porNome?.size === 1) (codigo = [...porNome][0]), (como = 'pelo nome do cliente');
      else if (porNome && porNome.size > 1) como = `nome com ${porNome.size} códigos`;
    }
    if (!codigo) semCodigo++;
    const depois = (pedPorCodigo.get(codigo) ?? []).filter((p) => p.nf !== c.nf && p.data > ult.data && dias(ult.data, p.data) <= JANELA);
    if (depois.length) comEntregaDepois++;
    const igual = depois.some((p) => p.valor !== null && Math.abs(Number(p.valor) - ult.valor) < 0.01);
    if (igual) mesmoValor++;
    linhas.push(
      [
        c.malhaFina ? 'MALHA FINA' : 'EM ABERTO',
        c.nf,
        c.cliente,
        codigo,
        como,
        moeda(ult.valor),
        fmt(ult.data),
        ult.rota,
        ult.veiculo,
        ult.motivo,
        dias(ult.data, hoje),
        depois.map((p) => `${fmt(p.data)} · ${p.id_carga} · ${op.get(`${p.data}|${p.id_carga}`)?.rota ?? ''} · NF ${p.nf} · R$ ${moeda(p.valor === null ? null : Number(p.valor))}`).join(' | '),
        igual ? 'SIM' : '',
      ].join(';'),
    );
  }
  mkdirSync('dados-locais', { recursive: true });
  writeFileSync('dados-locais/revisao-reentregas.csv', '﻿' + linhas.join('\n'));
  console.log(
    `NFs revisadas: ${alvo.length} (malha fina: ${alvo.filter((c) => c.malhaFina).length}; em aberto há mais de ${DIAS_ABERTO} dias: ${alvo.filter((c) => !c.malhaFina).length})\n` +
      `  mesmo cliente recebeu outra entrega em até ${JANELA} dias depois: ${comEntregaDepois} (com o MESMO valor: ${mesmoValor})\n` +
      `  sem código do cliente (não dá para procurar): ${semCodigo}\n` +
      'Arquivo: dados-locais/revisao-reentregas.csv',
  );
}

main().catch((e) => {
  console.error(`Falha: ${(e as Error).message}`);
  process.exitCode = 1;
});
