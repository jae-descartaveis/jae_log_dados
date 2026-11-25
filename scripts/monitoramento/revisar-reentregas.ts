/**
 * Revisão das reentregas paradas (23/11/2026, casos Sogras e Magazzino). Aplica as MESMAS regras do
 * dashboard (ciclo das NFs) a todo o histórico e lista, para cada NF que foi para reentrega e não saiu de novo:
 *  - REFATURADA (regra 56): o mesmo cliente recebeu NF nova de MESMO valor em até 7 dias -> cancelada;
 *  - ENTREGUE* (regra 53): o mesmo cliente recebeu outra NF (outro valor) que não voltou, em até 7 dias;
 *  - MALHA FINA (regra 52): mais de 30 dias sem reaparecer -> cancelada;
 *  - EM ABERTO: o resto (com as entregas ao mesmo cliente entre 8 e 15 dias, como pista).
 * As exceções só valem para reentrega demorada (mais de 5 dias sem nova saída da própria NF).
 *
 * Uso: npm run revisar-reentregas
 * Saída: dados-locais/revisao-reentregas.csv (fora do git). Nada é gravado no banco.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { ciclosNF, DIAS_ENTREGA_PRESUMIDA, DIAS_REENTREGA_DEMORADA, ultimaDataComDevolucoes, type SaidaNF } from '../../src/lib/monitoramento/dados/reentregas';
import { chave } from '../../src/lib/monitoramento/regras/normalizacao';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const PISTA = 15; // dias para listar entregas ao mesmo cliente como pista (além da janela da regra)
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const dias = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000);
const fmt = (iso: string) => iso.split('-').reverse().join('/');
const moeda = (v: number | null | undefined) => (v === null || v === undefined ? '' : v.toFixed(2).replace('.', ','));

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
type Ped = { data: string; id_carga: string; nf: string; valor: number | null; cliente_codigo: string | null };
type Ent = { data: string; id_carga: string; rota: string };

async function main() {
  const [dev, pedAtuais, removidos, ent] = await Promise.all([
    todas<Dev>('devolucoes', 'data,nf,tratativa,cliente,rota,veiculo,motivo,valor_nf'),
    todas<Ped>('pedidos', 'data,id_carga,nf,valor,cliente_codigo'),
    todas<Ped>('pedidos_removidos', 'data,id_carga,nf,valor,cliente_codigo'),
    todas<Ent>('entregas', 'data,id_carga,rota'),
  ]);
  // Saídas que o Fusion apagou depois (pedidos_removidos) contam como a saída original da NF.
  const atuais = new Set(pedAtuais.map((p) => `${p.data}|${p.id_carga}|${p.nf}`));
  const ped = [...pedAtuais, ...removidos.filter((p) => !atuais.has(`${p.data}|${p.id_carga}|${p.nf}`))];
  const rota = new Map(ent.map((e) => [`${e.data}|${e.id_carga}`, e.rota]));
  const saida = (p: Ped): SaidaNF => ({ nf: p.nf, data: p.data, idCarga: p.id_carga, rota: rota.get(`${p.data}|${p.id_carga}`) ?? '', cliente: p.cliente_codigo ?? undefined, valor: p.valor === null ? undefined : Number(p.valor) });
  const pedPorNF = new Map<string, Ped[]>();
  const pedPorCodigo = new Map<string, Ped[]>();
  for (const p of ped) {
    pedPorNF.set(p.nf, [...(pedPorNF.get(p.nf) ?? []), p]);
    if (p.cliente_codigo) pedPorCodigo.set(p.cliente_codigo, [...(pedPorCodigo.get(p.cliente_codigo) ?? []), p]);
  }
  const devolveu = new Set(dev.map((d) => `${d.nf}|${d.data}`));

  // Código do cliente de cada NF devolvida: pela própria NF; senão, pelo nome (só se levar a um código só).
  const codigoDaNF = new Map<string, string>();
  for (const p of ped) if (p.cliente_codigo) codigoDaNF.set(p.nf, p.cliente_codigo);
  const codigosDoNome = new Map<string, Set<string>>();
  for (const d of dev) {
    const c = codigoDaNF.get(d.nf);
    if (c && d.cliente) codigosDoNome.set(chave(d.cliente), (codigosDoNome.get(chave(d.cliente)) ?? new Set()).add(c));
  }
  const ultima = new Map<string, Dev>();
  for (const d of dev) if (!ultima.has(d.nf) || d.data > ultima.get(d.nf)!.data) ultima.set(d.nf, d);
  const codigo = new Map<string, { codigo: string; como: string }>();
  for (const [nf, d] of ultima) {
    const c = codigoDaNF.get(nf);
    if (c) codigo.set(nf, { codigo: c, como: 'pela NF' });
    else {
      const s = codigosDoNome.get(chave(d.cliente ?? ''));
      if (s?.size === 1) codigo.set(nf, { codigo: [...s][0], como: 'pelo nome do cliente' });
    }
  }

  // Saídas próprias + candidatas do mesmo cliente (janela da regra), como o dashboard monta.
  const saidas: SaidaNF[] = ped.filter((p) => ultima.has(p.nf)).map(saida);
  for (const [nf, d] of ultima) {
    const c = codigo.get(nf)?.codigo;
    if (!c) continue;
    for (const p of pedPorCodigo.get(c) ?? [])
      if (p.nf !== nf && p.data > d.data && dias(d.data, p.data) <= DIAS_ENTREGA_PRESUMIDA) saidas.push({ ...saida(p), paraNF: nf, voltou: devolveu.has(`${p.nf}|${p.data}`) || undefined });
  }
  const datasDev = [...new Set(dev.map((d) => d.data))].sort().map((data) => ({ data, devolucoes: 1 }));
  const devs = dev.map((d) => ({ ...d, valor: Number(d.valor_nf ?? 0), motivo: d.motivo ?? '', cliente: d.cliente ?? '', rota: d.rota ?? '', veiculo: d.veiculo ?? '', ajudantes: '', motorista: '' }));
  const ciclos = ciclosNF(devs as never, hoje, { saidas, ultimaDataDevolucoes: ultimaDataComDevolucoes(datasDev) });

  // Alvo: reentregas sem nova saída da própria NF, paradas há mais de DIAS_REENTREGA_DEMORADA dias.
  const alvo = [...ciclos.values()].filter((c) => {
    const ult = c.tentativas.at(-1)!;
    const tentouCancelar = c.tentativas.some((t) => t.tratativa === 'CANCELAR');
    return !tentouCancelar && !c.saidas.some((x) => x.data > ult.data) && dias(ult.data, hoje) > DIAS_REENTREGA_DEMORADA;
  });
  const cat = (c: (typeof alvo)[number]) => (c.refaturada ? 'REFATURADA (cancelada)' : c.presumida ? 'ENTREGUE*' : c.malhaFina ? 'MALHA FINA (cancelada)' : 'EM ABERTO');
  const linhas = ['resultado;nf;cliente;codigo_cliente;como_achou_codigo;valor_pedido;ultima_tentativa;rota;motivo;dias_parada;nf_que_explica (data · romaneio · NF · valor);pistas: mesmo cliente em 8 a 15 dias'];
  const resumo = new Map<string, number>();
  for (const c of alvo) {
    const ult = c.tentativas.at(-1)!;
    const r = cat(c);
    resumo.set(r, (resumo.get(r) ?? 0) + 1);
    const explica = c.refaturada ?? (c.presumida ? c.entrega : undefined);
    const cod = codigo.get(c.nf);
    const pistas = (pedPorCodigo.get(cod?.codigo ?? '') ?? []).filter((p) => p.nf !== c.nf && dias(ult.data, p.data) > DIAS_ENTREGA_PRESUMIDA && dias(ult.data, p.data) <= PISTA);
    linhas.push(
      [
        r, c.nf, c.cliente, cod?.codigo ?? '', cod?.como ?? 'sem código', moeda(c.saidas.find((x) => x.valor !== undefined)?.valor ?? ult.valor), fmt(ult.data), ult.rota, ult.motivo, dias(ult.data, hoje),
        explica ? `${fmt(explica.data)} · ${explica.idCarga} · NF ${explica.nf} · R$ ${moeda(explica.valor)}` : '',
        pistas.map((p) => `${fmt(p.data)} · NF ${p.nf} · R$ ${moeda(p.valor === null ? null : Number(p.valor))}`).join(' | '),
      ].join(';'),
    );
  }
  mkdirSync('dados-locais', { recursive: true });
  writeFileSync('dados-locais/revisao-reentregas.csv', '﻿' + linhas.join('\n'));
  console.log(`Reentregas paradas há mais de ${DIAS_REENTREGA_DEMORADA} dias (sem nova saída da própria NF): ${alvo.length}`);
  for (const [k, n] of [...resumo].sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${n}`);
  console.log(`  sem código do cliente: ${alvo.filter((c) => !codigo.has(c.nf)).length}`);
  console.log('Arquivo: dados-locais/revisao-reentregas.csv');
}

main().catch((e) => {
  console.error(`Falha: ${(e as Error).message}`);
  process.exitCode = 1;
});
