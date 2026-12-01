'use client';

/**
 * FEED DE ALERTAS OPERACIONAIS (aba Alertas, pedido de 24/11/2026).
 * Cada alerta é um quadro separado, com nível (crítico, atenção, informativo) e uma ou mais tags de tema.
 * Além dos alertas que já existiam (rotas abaixo da meta, reincidentes, equipes, motivos, clientes, vales),
 * o sistema cruza indicadores com datas e custos para apontar padrões. Os cruzamentos novos saem marcados
 * como "Novo · a validar" até o usuário confirmar que fazem sentido (lista em docs/O_QUE_TEMOS_PARA_HOJE.md).
 */
import { useEffect, useMemo, useState } from 'react';
import type { PlacarFeedback } from '@/app/api/monitoramento/alertas/feedback/route';
import type { Referencia } from '@/app/api/monitoramento/alertas/comparacoes/route';
import { chavesPeriodo, contar, fmtData, fmtMoeda, fmtNum, fmtPct, fmtPeriodo, porGrupo } from '@/lib/monitoramento/dados/agregacoes';
import { aplicarFiltros, FILTROS_VAZIOS } from '@/lib/monitoramento/dados/filtros';
import type { Devolucao, Entrega } from '@/lib/monitoramento/dados/tipos';
import { placaChave } from '@/lib/monitoramento/dados/vales';
import { META_EFICIENCIA } from '@/lib/monitoramento/regras/config';
import { consolidar, eficiencia, semaforo } from '@/lib/monitoramento/regras/indicadores';
import { chave, rotuloPessoa } from '@/lib/monitoramento/regras/normalizacao';
import type { calcularFinanceiro, calcularVales, Contexto, impactoVales } from './blocos';
import { Painel } from './ui';
import s from './dashboard.module.css';

export type Nivel = 'critico' | 'atencao' | 'info';
export type Tema = 'comparacoes' | 'eficiencia' |'rotas' | 'equipe' | 'motivos' | 'devolucoes' | 'clientes' | 'vales' | 'financeiro' | 'padroes';

export interface AlertaFeed {
  id: string;
  nivel: Nivel;
  temas: Tema[];
  titulo: string;
  /** A leitura do sistema: o que o cruzamento mostra, em uma ou duas frases. */
  descricao: string;
  destaque?: string;
  linhas?: [string, string][];
  /** O que revisar, a partir do motivo principal (rotas, motoristas, clientes e motivos). */
  recomendacao?: string;
  /** Cruzamento novo, ainda a validar pelo usuário. */
  novo?: boolean;
}

const NIVEIS: Record<Nivel, { rotulo: string; cor: string; bg: string }> = {
  critico: { rotulo: 'Crítico', cor: 'var(--vermelho)', bg: 'var(--vermelho-bg)' },
  atencao: { rotulo: 'Atenção', cor: 'var(--amarelo)', bg: 'var(--amarelo-bg)' },
  info: { rotulo: 'Informativo', cor: 'var(--teal-700)', bg: 'var(--teal-50)' },
};
const TEMAS: Record<Tema, string> = {
  comparacoes: 'Comparações',
  eficiencia: 'Pontualidade & Entrega',
  rotas: 'Rotas',
  equipe: 'Equipe',
  motivos: 'Motivos',
  devolucoes: 'Devoluções',
  clientes: 'Clientes',
  vales: 'Vales',
  financeiro: 'Financeiro',
  padroes: 'Padrões e tendências',
};
const ORDEM_NIVEL: Nivel[] = ['critico', 'atencao', 'info'];

type Fin = ReturnType<typeof calcularFinanceiro>;
type Vales = ReturnType<typeof calcularVales>;
type Impacto = ReturnType<typeof impactoVales>;

const DIA_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const diaSemana = (d: string) => new Date(`${d}T12:00:00`).getDay();
const semanaDoMes = (d: string) => Math.ceil(Number(d.slice(8, 10)) / 7);
const pp = (x: number) => `${(x * 100).toFixed(1).replace('.', ',')} p.p.`;
const media = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);
const efDe = (ops: Entrega[]) => consolidar(ops).eficiencia;

// ------------------------------------------------------------------ comparação entre dois pontos
/**
 * Ideia central do feed (24/11/2026): perceber a diferença entre dois pontos (dois dias, a mesma rota em dias
 * seguidos, o mesmo dia ou mês em anos diferentes...) e apontar o porquê: volume, troca de equipe, rotas que
 * somaram retornos, vales e os motivos que mais cresceram.
 */
export interface Ponto {
  rotulo: string;
  fe: Entrega[];
  fd: Devolucao[];
}
const chavePD = (x: { data: string; veiculo: string | null }) => `${x.data}|${placaChave(x.veiculo ?? '')}`;
function devsDe(ops: Entrega[], fd: Devolucao[]) {
  const k = new Set(ops.map(chavePD));
  return fd.filter((x) => k.has(chavePD(x)));
}
/** Motivos que mais cresceram de a para b (b − a, só os positivos). */
function motivosDelta(a: Devolucao[], b: Devolucao[]): [string, number][] {
  const m = new Map<string, number>();
  for (const x of b) if (x.motivo) m.set(x.motivo, (m.get(x.motivo) ?? 0) + 1);
  for (const x of a) if (x.motivo) m.set(x.motivo, (m.get(x.motivo) ?? 0) - 1);
  return [...m].filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]);
}
/** O porquê da diferença de a para b, em linhas "rótulo | explicação". */
function explicar(a: Ponto, b: Ponto, umaRota: boolean): [string, string][] {
  const r: [string, string][] = [];
  const ta = consolidar(a.fe), tb = consolidar(b.fe);
  if (ta.pedidos && Math.abs(tb.pedidos / ta.pedidos - 1) >= 0.1) {
    r.push(['Volume', `${tb.pedidos > ta.pedidos ? 'subiu' : 'caiu'} ${fmtPct(Math.abs(tb.pedidos / ta.pedidos - 1), 0)} (${fmtNum(ta.pedidos)} → ${fmtNum(tb.pedidos)} pedidos)`]);
  }
  if (umaRota) {
    const nomes = (ops: Entrega[]) => new Set(ops.map((e) => rotuloPessoa(e.motorista, e.transportadoras.motorista)).filter(Boolean));
    const ma = nomes(a.fe), mb = nomes(b.fe);
    if ([...mb].some((x) => !ma.has(x)) || [...ma].some((x) => !mb.has(x))) r.push(['Equipe', `motorista trocou: ${[...ma].join(', ') || '—'} → ${[...mb].join(', ') || '—'}`]);
  } else {
    const ret = new Map<string, number>();
    for (const e of b.fe) ret.set(e.rota, (ret.get(e.rota) ?? 0) + e.retornos);
    for (const e of a.fe) ret.set(e.rota, (ret.get(e.rota) ?? 0) - e.retornos);
    const top = [...ret].filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]).slice(0, 3);
    if (top.length) r.push(['Rotas', `mais retornos em ${top.map(([x, n]) => `${x} (+${n})`).join(', ')}`]);
  }
  const va = ta.vales ?? 0, vb = tb.vales ?? 0;
  if (vb - va >= 2) r.push(['Vales', `mais vales na carga (${va} → ${vb}, ${tb.valesRealizados ?? 0} realizados)`]);
  const md = motivosDelta(a.fd, b.fd).slice(0, 3);
  if (md.length) r.push(['Motivos', `cresceram ${md.map(([m, n]) => `"${m}" (+${n})`).join(', ')}`]);
  return r;
}
function recomendarComparacao(alvo: string, motivo: [string, string][]): string {
  const m = motivo.find(([k]) => k === 'Motivos');
  const eq = motivo.find(([k]) => k === 'Equipe');
  const vol = motivo.find(([k]) => k === 'Volume');
  if (m) return `Revisar ${alvo} com foco no motivo que mais cresceu: ${m[1].replace(/^cresceram /, '')}.`;
  if (eq) return `Revisar ${alvo}: a queda coincide com a troca de equipe (${eq[1].replace(/^motorista trocou: /, '')}).`;
  if (vol) return `Revisar ${alvo}: a diferença acompanha a mudança de volume (${vol[1]}); conferir dimensionamento de equipe e frota.`;
  return `Revisar ${alvo} com a equipe: não há diferença clara de volume, equipe ou motivo registrado.`;
}
/** Alertas da comparação do período atual com um ponto de referência (período anterior, mesmo período no ano anterior...). */
export function compararPontos(atual: Ponto, ref: Ponto, idBase: string, refDesc: string): AlertaFeed[] {
  const A: AlertaFeed[] = [];
  if (!atual.fe.length || !ref.fe.length) return A;
  const ta = consolidar(ref.fe), tb = consolidar(atual.fe);
  // Pontualidade & Entrega geral.
  if (ta.eficiencia !== null && tb.eficiencia !== null && Math.abs(tb.eficiencia - ta.eficiencia) >= 0.015) {
    const d = tb.eficiencia - ta.eficiencia;
    const motivo = explicar(ref, atual, false);
    A.push({
      id: `${idBase}Ef`,
      nivel: d <= -0.03 ? 'critico' : d < 0 ? 'atencao' : 'info',
      temas: ['comparacoes', 'eficiencia'],
      titulo: `Pontualidade & Entrega ${d < 0 ? 'caiu' : 'subiu'} frente a ${refDesc}`,
      descricao: `${fmtPct(ta.eficiencia)} em ${ref.rotulo} → ${fmtPct(tb.eficiencia)} em ${atual.rotulo} (${d < 0 ? '−' : '+'}${pp(Math.abs(d))}).`,
      destaque: `${d < 0 ? '−' : '+'}${pp(Math.abs(d))}`,
      linhas: motivo,
      recomendacao: d < 0 ? recomendarComparacao(`o período ${atual.rotulo}`, motivo) : undefined,
    });
  }
  // Rotas que mais pioraram (a mesma rota nos dois pontos).
  const piores: { rota: string; a: number; b: number; motivo: [string, string][] }[] = [];
  for (const rota of new Set(atual.fe.map((e) => e.rota))) {
    const oa = ref.fe.filter((e) => e.rota === rota), ob = atual.fe.filter((e) => e.rota === rota);
    const ra = consolidar(oa), rb = consolidar(ob);
    if (ra.pedidos < 5 || rb.pedidos < 5 || ra.eficiencia === null || rb.eficiencia === null) continue;
    if (ra.eficiencia - rb.eficiencia >= 0.05) {
      piores.push({ rota, a: ra.eficiencia, b: rb.eficiencia, motivo: explicar({ rotulo: '', fe: oa, fd: devsDe(oa, ref.fd) }, { rotulo: '', fe: ob, fd: devsDe(ob, atual.fd) }, true) });
    }
  }
  if (piores.length) {
    piores.sort((x, y) => y.a - y.b - (x.a - x.b));
    A.push({
      id: `${idBase}Rotas`,
      nivel: piores[0].a - piores[0].b >= 0.15 ? 'critico' : 'atencao',
      temas: ['comparacoes', 'rotas', 'eficiencia'],
      titulo: `Rotas que pioraram frente a ${refDesc}`,
      descricao: `${piores.length} rota(s) perderam 5 p.p. ou mais de pontualidade & entrega entre ${ref.rotulo} e ${atual.rotulo}.`,
      destaque: fmtNum(piores.length),
      linhas: piores.slice(0, 5).map((p) => [p.rota, `${fmtPct(p.a)} → ${fmtPct(p.b)} · ${p.motivo.map(([, t]) => t).join('; ') || 'sem diferença clara de volume, equipe ou motivo'}`]),
      recomendacao: recomendarComparacao(`a rota ${piores[0].rota}`, piores[0].motivo),
    });
  }
  // Volume.
  if (ta.pedidos && Math.abs(tb.pedidos / ta.pedidos - 1) >= 0.15) {
    const v = tb.pedidos / ta.pedidos - 1;
    const delta = new Map<string, number>();
    for (const e of atual.fe) delta.set(e.rota, (delta.get(e.rota) ?? 0) + e.pedidos);
    for (const e of ref.fe) delta.set(e.rota, (delta.get(e.rota) ?? 0) - e.pedidos);
    const mov = [...delta].sort((x, y) => (v > 0 ? y[1] - x[1] : x[1] - y[1])).filter(([, n]) => (v > 0 ? n > 0 : n < 0)).slice(0, 5);
    A.push({
      id: `${idBase}Volume`,
      nivel: 'info',
      temas: ['comparacoes', 'padroes'],
      titulo: `Volume de pedidos ${v > 0 ? 'subiu' : 'caiu'} frente a ${refDesc}`,
      descricao: `${fmtNum(ta.pedidos)} pedidos em ${ref.rotulo} → ${fmtNum(tb.pedidos)} em ${atual.rotulo} (${v > 0 ? '+' : '−'}${fmtPct(Math.abs(v), 0)}). Pontualidade & Entrega ${fmtPct(ta.eficiencia)} → ${fmtPct(tb.eficiencia)}.`,
      destaque: `${v > 0 ? '+' : '−'}${fmtPct(Math.abs(v), 0)}`,
      linhas: mov.map(([r, n]) => [r, `${n > 0 ? '+' : ''}${fmtNum(n)} pedidos`]),
    });
  }
  // Devoluções.
  const da = ref.fd.length, db = atual.fd.length;
  if (da && Math.abs(db - da) >= 5 && Math.abs(db / da - 1) >= 0.3) {
    const subiu = db > da;
    const md = subiu ? motivosDelta(ref.fd, atual.fd) : motivosDelta(atual.fd, ref.fd);
    A.push({
      id: `${idBase}Dev`,
      nivel: subiu ? 'atencao' : 'info',
      temas: ['comparacoes', 'devolucoes', 'motivos'],
      titulo: `Devoluções ${subiu ? 'subiram' : 'caíram'} frente a ${refDesc}`,
      descricao: `${fmtNum(da)} devoluções em ${ref.rotulo} → ${fmtNum(db)} em ${atual.rotulo} (${subiu ? '+' : '−'}${fmtPct(Math.abs(db / da - 1), 0)}). ${subiu ? 'Motivos que mais cresceram' : 'Motivos que mais diminuíram'} abaixo.`,
      destaque: `${subiu ? '+' : '−'}${fmtPct(Math.abs(db / da - 1), 0)}`,
      linhas: md.slice(0, 5).map(([m, n]) => [m, `${subiu ? '+' : '−'}${n}`]),
      recomendacao: subiu && md[0] ? `Revisar "${md[0][0]}", o motivo que mais cresceu (+${md[0][1]}).` : undefined,
    });
  }
  return A;
}

// ------------------------------------------------------------------ geração
export function gerarAlertas(c: Contexto, fin: Fin, v: Vales, im: Impacto): AlertaFeed[] {
  const A: AlertaFeed[] = [];
  const { fe, fd } = c;
  if (!fe.length && !fd.length) return A;
  const dias = [...new Set(fe.map((e) => e.data))].sort();
  const variosDias = dias.length > 1;
  const geral = consolidar(fe);
  const efGeral = geral.eficiencia;
  const rotas = porGrupo(fe, (e) => e.rota).filter((r) => r.eficiencia !== null);
  const meta = fmtPct(META_EFICIENCIA, 0);

  // Valor de cada rota (entradas) e corte das rotas "valiosas": o quarto de maior entrada no período.
  const entradasRota = new Map([...fin.porRota.values()].map((r) => [r.rota, r.entradas]));
  const valoresOrd = [...entradasRota.values()].filter((x) => x > 0).sort((a, b) => b - a);
  const corteValiosa = valoresOrd.length >= 4 ? valoresOrd[Math.max(0, Math.ceil(valoresOrd.length / 4) - 1)] : Infinity;
  const valiosa = (rota: string) => (entradasRota.get(rota) ?? 0) >= corteValiosa;

  // (A conferência planilha do dia × base de devoluções saiu do feed em 24/11/2026: vale a base de devoluções.)

  // Motivos por trás de uma rota/motorista: devoluções das mesmas operações (mesmo dia + mesma placa).
  const placaDia = (x: { data: string; veiculo: string | null }) => `${x.data}|${placaChave(x.veiculo ?? '')}`;
  const devsDasOps = (ops: Entrega[]) => {
    const k = new Set(ops.map(placaDia));
    return fd.filter((x) => k.has(placaDia(x)));
  };
  const motivosTop = (devs: Devolucao[], n = 2) => contar(devs.filter((x) => x.motivo), (x) => x.motivo).slice(0, n);
  const textoMotivos = (devs: Devolucao[]) => {
    const t = motivosTop(devs);
    return t.length ? `motivo: ${t.map(([m, q]) => `${m} (${q})`).join(', ')}` : 'sem NF na base de devoluções';
  };
  const recomendar = (alvo: string, devs: Devolucao[]) => {
    const [top] = motivosTop(devs, 1);
    if (!top) return `Revisar ${alvo}: os retornos não têm NF na base de devoluções; conferir com a equipe o que voltou e por quê.`;
    const setor = devs.find((x) => x.motivo === top[0])?.setor;
    return `Revisar ${alvo} com foco em "${top[0]}"${setor ? ` (setor ${setor})` : ''}, que responde por ${top[1]} de ${devs.length} devolução(ões).`;
  };
  const opsDaRota = (r: string) => fe.filter((e) => e.rota === r);
  // Vales ligados à pontualidade & entrega da rota (pedido de 24/11/2026): vales realizados e ponderada ao lado dos pedidos.
  const textoVales = (r: string) => {
    const x = v.porRota.get(r);
    if (!x || !x.vales) return '';
    return ` · vales ${x.sim}/${x.vales} (${fmtPct(x.sim / x.vales, 0)}), ponderada ${fmtPct(eficiencia(x.realizadas + x.sim, x.pedidos + x.vales))}`;
  };

  // ============ Pontualidade & Entrega e rotas
  if (efGeral !== null && efGeral < META_EFICIENCIA) {
    A.push({
      id: 'efGeral',
      nivel: semaforo(efGeral) === 'VERMELHO' ? 'critico' : 'atencao',
      temas: ['eficiencia'],
      titulo: 'Pontualidade & Entrega do período abaixo da meta',
      descricao: `A pontualidade & entrega ficou em ${fmtPct(efGeral)}, ${pp(META_EFICIENCIA - efGeral)} abaixo da meta de ${meta}: ${fmtNum(geral.retornos)} pedido(s) retornaram de ${fmtNum(geral.pedidos)}.`,
      destaque: fmtPct(efGeral),
    });
  }
  const abaixo = rotas.filter((r) => r.eficiencia! < META_EFICIENCIA).sort((a, b) => a.eficiencia! - b.eficiencia!);
  if (abaixo.length) {
    const retornosAbaixo = abaixo.reduce((a, r) => a + r.retornos, 0);
    A.push({
      id: 'rotasAbaixo',
      nivel: abaixo.some((r) => r.semaforo === 'VERMELHO') ? 'critico' : 'atencao',
      temas: ['eficiencia', 'rotas'],
      titulo: `Rotas abaixo da meta de ${meta}`,
      descricao: `${abaixo.length} de ${rotas.length} rota(s) ficaram abaixo da meta e somam ${fmtNum(retornosAbaixo)} retorno(s)${geral.retornos ? `, ${fmtPct(retornosAbaixo / geral.retornos, 0)} de todos os retornos do período` : ''}.`,
      destaque: `${abaixo.length} de ${rotas.length}`,
      linhas: abaixo.slice(0, 5).map((r) => [r.chave, `${fmtPct(r.eficiencia)} · ${r.retornos} retorno(s) de ${r.pedidos}${textoVales(r.chave)} · ${textoMotivos(devsDasOps(opsDaRota(r.chave)))}`]),
      recomendacao: recomendar(`as rotas ${abaixo.slice(0, 3).map((r) => r.chave).join(', ')}`, devsDasOps(abaixo.flatMap((r) => opsDaRota(r.chave)))),
    });
  }
  if (variosDias) {
    const diasAbaixo = new Map<string, number>();
    for (const g of porGrupo(fe, (e) => `${e.rota}\u0000${e.data}`)) {
      if (g.eficiencia !== null && g.eficiencia < META_EFICIENCIA) {
        const r = g.chave.split('\u0000')[0];
        diasAbaixo.set(r, (diasAbaixo.get(r) ?? 0) + 1);
      }
    }
    const reinc = [...diasAbaixo].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
    if (reinc.length) {
      A.push({
        id: 'reincidentes',
        nivel: 'critico',
        temas: ['eficiencia', 'rotas', 'padroes'],
        titulo: 'Rotas reincidentes abaixo da meta',
        descricao: `${reinc.length} rota(s) ficaram abaixo da meta em 2 dias ou mais do período. Não é um dia ruim isolado: o problema se repete.`,
        destaque: fmtNum(reinc.length),
        linhas: reinc.slice(0, 5).map(([r, n]) => [r, `${n} dia(s) abaixo da meta${textoVales(r)} · ${textoMotivos(devsDasOps(opsDaRota(r)))}`]),
        recomendacao: recomendar(`a rota ${reinc[0][0]} (a mais reincidente)`, devsDasOps(opsDaRota(reinc[0][0]))),
      });
    }
  }

  // Rotas abaixo da meta que também falham nos vales (pontualidade & entrega × vales).
  const falhamVales = abaixo.filter((r) => {
    const x = v.porRota.get(r.chave);
    return x && x.vales >= 2 && x.sim / x.vales < META_EFICIENCIA;
  });
  if (falhamVales.length) {
    A.push({
      id: 'rotasVales',
      nivel: 'atencao',
      temas: ['rotas', 'eficiencia', 'vales'],
      titulo: 'Rotas abaixo da meta que também falham nos vales',
      descricao: `${falhamVales.length} rota(s) ficaram abaixo da meta nos pedidos e também deixaram vales sem realizar. O problema não é só da carga do dia: a rota não fecha nem o que já estava pendente.`,
      destaque: fmtNum(falhamVales.length),
      linhas: falhamVales.slice(0, 5).map((r) => [r.chave, `pedidos ${fmtPct(r.eficiencia)}${textoVales(r.chave)}`]),
      recomendacao: recomendar(`a rota ${falhamVales[0].chave} (pedidos e vales)`, devsDasOps(opsDaRota(falhamVales[0].chave))),
      novo: true,
    });
  }

  // Rota de alto valor abaixo da meta (cruzamento pontualidade & entrega × entradas).
  const valiosasAbaixo = abaixo.filter((r) => valiosa(r.chave));
  if (valiosasAbaixo.length) {
    A.push({
      id: 'valiosaAbaixo',
      nivel: 'critico',
      temas: ['rotas', 'eficiencia', 'financeiro'],
      titulo: 'Rotas de alto valor abaixo da meta',
      descricao: `Entre as rotas que mais trazem entrada (o quarto de maior valor do período), ${valiosasAbaixo.length} ficaram abaixo da meta. Cada retorno nelas pesa mais no faturamento.`,
      destaque: fmtNum(valiosasAbaixo.length),
      linhas: valiosasAbaixo.slice(0, 5).map((r) => [r.chave, `${fmtPct(r.eficiencia)} · entradas ${fmtMoeda(entradasRota.get(r.chave) ?? 0)} · ${textoMotivos(devsDasOps(opsDaRota(r.chave)))}`]),
      recomendacao: `Prioridade de revisão por valor. ${recomendar(`a rota ${valiosasAbaixo[0].chave}`, devsDasOps(opsDaRota(valiosasAbaixo[0].chave)))}`,
      novo: true,
    });
  }

  // Tendência dentro do período: primeira metade × segunda metade das operações de cada rota.
  if (dias.length >= 4) {
    const queda: [string, number, number][] = [];
    const alta: [string, number, number][] = [];
    for (const r of rotas) {
      const ops = fe.filter((e) => e.rota === r.chave).sort((a, b) => a.data.localeCompare(b.data));
      if (ops.length < 4) continue;
      const meio = Math.floor(ops.length / 2);
      const a = efDe(ops.slice(0, meio));
      const b = efDe(ops.slice(meio));
      if (a === null || b === null) continue;
      if (a - b >= 0.05) queda.push([r.chave, a, b]);
      if (b - a >= 0.05) alta.push([r.chave, a, b]);
    }
    if (queda.length) {
      queda.sort((x, y) => y[1] - y[2] - (x[1] - x[2]));
      A.push({
        id: 'tendenciaQueda',
        nivel: 'atencao',
        temas: ['rotas', 'eficiencia', 'padroes'],
        titulo: 'Rotas em queda ao longo do período',
        descricao: `${queda.length} rota(s) pioraram 5 p.p. ou mais da primeira para a segunda metade das suas operações no período. A tendência é de piora, não um dia isolado.`,
        destaque: fmtNum(queda.length),
        linhas: queda.slice(0, 5).map(([r, a, b]) => [r, `${fmtPct(a)} → ${fmtPct(b)}${textoVales(r)} · ${textoMotivos(devsDasOps(opsDaRota(r)))}`]),
        recomendacao: recomendar(`a rota ${queda[0][0]} (maior queda)`, devsDasOps(opsDaRota(queda[0][0]))),
        novo: true,
      });
    }
    if (alta.length) {
      alta.sort((x, y) => y[2] - y[1] - (x[2] - x[1]));
      A.push({
        id: 'tendenciaAlta',
        nivel: 'info',
        temas: ['rotas', 'eficiencia', 'padroes'],
        titulo: 'Rotas em recuperação ao longo do período',
        descricao: `${alta.length} rota(s) melhoraram 5 p.p. ou mais da primeira para a segunda metade das suas operações no período.`,
        destaque: fmtNum(alta.length),
        linhas: alta.slice(0, 5).map(([r, a, b]) => [r, `${fmtPct(a)} → ${fmtPct(b)}`]),
        novo: true,
      });
    }
  }

  // ============ Equipe: motorista afetando a pontualidade & entrega de várias rotas
  const porMotorista = new Map<string, Entrega[]>();
  for (const e of fe) {
    if (!e.motorista) continue;
    const k = rotuloPessoa(e.motorista, e.transportadoras.motorista);
    if (!porMotorista.has(k)) porMotorista.set(k, []);
    porMotorista.get(k)!.push(e);
  }
  const motoristasCriticos = [...porMotorista]
    .map(([nome, ops]) => {
      const ef = efDe(ops);
      const rotasRuins = [...new Set(ops.filter((e) => e.eficiencia !== null && e.realizadas / (e.pedidos || 1) < META_EFICIENCIA).map((e) => e.rota))];
      return { nome, ops, ef, rotasRuins, valiosas: rotasRuins.filter(valiosa) };
    })
    .filter((m) => m.rotasRuins.length >= 2 && m.ef !== null && efGeral !== null && m.ef < efGeral - 0.01)
    .sort((a, b) => b.valiosas.length - a.valiosas.length || b.rotasRuins.length - a.rotasRuins.length)
    .slice(0, 5);
  for (const m of motoristasCriticos) {
    const val = m.valiosas[0];
    A.push({
      id: `motorista-${m.nome}`,
      nivel: val ? 'critico' : 'atencao',
      temas: val ? ['equipe', 'eficiencia', 'rotas', 'financeiro'] : ['equipe', 'eficiencia', 'rotas'],
      titulo: `Motorista afetando a pontualidade & entrega de ${m.rotasRuins.length} rotas`,
      descricao:
        `${m.nome} ficou abaixo da meta em ${m.rotasRuins.length} rota(s) diferentes, com pontualidade & entrega de ${fmtPct(m.ef)} contra ${fmtPct(efGeral)} do período.` +
        (val ? ` Uma delas é ${val}, entre as rotas de maior valor (${fmtMoeda(entradasRota.get(val) ?? 0)} em entradas).` : ' O padrão acompanha a pessoa, não a rota.'),
      destaque: fmtPct(m.ef),
      linhas: m.rotasRuins.slice(0, 5).map((r) => {
        const ops = m.ops.filter((e) => e.rota === r);
        const vl = ops.reduce((a, e) => a + (e.vales ?? 0), 0);
        const vr = ops.reduce((a, e) => a + (e.valesRealizados ?? 0), 0);
        return [r, `${fmtPct(efDe(ops))} em ${ops.length} operação(ões)${valiosa(r) ? ' · rota de alto valor' : ''}${vl ? ` · vales ${vr}/${vl}` : ''} · ${textoMotivos(devsDasOps(ops))}`];
      }),
      recomendacao: recomendar(`as entregas de ${m.nome}`, devsDasOps(m.ops)),
      novo: true,
    });
  }
  const equipes = contar(
    fd.filter((x) => x.motorista || x.ajudantes),
    (x) => [x.motorista, x.ajudantes].filter(Boolean).join(' + '),
  ).filter(([, n]) => n >= 2);
  if (equipes.length) {
    A.push({
      id: 'equipes',
      nivel: 'atencao',
      temas: ['equipe', 'devolucoes'],
      titulo: 'Equipes com mais ocorrências',
      descricao: `${equipes.length} equipe(s) (motorista + ajudantes) tiveram 2 ou mais devoluções no período.`,
      destaque: fmtNum(equipes[0][1]),
      linhas: equipes.slice(0, 5).map(([eq, n]) => [eq, `${n} ocorrência(s) · ${textoMotivos(fd.filter((x) => [x.motorista, x.ajudantes].filter(Boolean).join(' + ') === eq))}`]),
      recomendacao: recomendar(`a equipe ${equipes[0][0]}`, fd.filter((x) => [x.motorista, x.ajudantes].filter(Boolean).join(' + ') === equipes[0][0])),
    });
  }

  // ============ Devoluções
  const codigo = new Map(c.motivos.map((m) => [chave(m.descricao), m.codigo]));
  const comId = (m: string) => `${codigo.get(chave(m)) ?? '—'} - ${m}`;
  const [topReent] = contar(fd.filter((x) => x.tratativa === 'REENTREGA'), (x) => x.motivo);
  const [topCanc] = contar(fd.filter((x) => x.tratativa === 'CANCELAR'), (x) => x.motivo);
  const nReent = fd.filter((x) => x.tratativa === 'REENTREGA').length;
  const nCanc = fd.filter((x) => x.tratativa === 'CANCELAR').length;
  const setorDe = (m: string) => fd.find((x) => x.motivo === m && x.setor)?.setor;
  const revisarSetor = (m: string) => {
    const st = setorDe(m);
    return st ? `Revisar "${m}" com o setor ${st}.` : `Revisar "${m}" e definir o setor responsável.`;
  };
  if (topReent) {
    A.push({
      id: 'motivoReent',
      nivel: 'atencao',
      temas: ['motivos', 'devolucoes'],
      titulo: 'Motivo com mais reentregas',
      descricao: `${comId(topReent[0])} responde por ${topReent[1]} de ${nReent} reentrega(s) (${fmtPct(topReent[1] / (nReent || 1), 0)}).`,
      destaque: fmtNum(topReent[1]),
      recomendacao: revisarSetor(topReent[0]),
    });
  }
  if (topCanc) {
    A.push({
      id: 'motivoCanc',
      nivel: 'critico',
      temas: ['motivos', 'devolucoes'],
      titulo: 'Motivo com mais cancelamentos',
      descricao: `${comId(topCanc[0])} responde por ${topCanc[1]} de ${nCanc} cancelamento(s) (${fmtPct(topCanc[1] / (nCanc || 1), 0)}).`,
      destaque: fmtNum(topCanc[1]),
      recomendacao: revisarSetor(topCanc[0]),
    });
  }

  // ============ Só motivos (pedido de 24/11/2026)
  const motivos = new Map<string, Devolucao[]>();
  for (const x of fd) {
    if (!x.motivo) continue;
    if (!motivos.has(x.motivo)) motivos.set(x.motivo, []);
    motivos.get(x.motivo)!.push(x);
  }
  // Motivo de maior valor devolvido.
  const porValor = [...motivos].map(([m, xs]) => [m, xs.reduce((a, x) => a + x.valor, 0), xs.length] as const).sort((a, b) => b[1] - a[1]);
  if (porValor.length >= 2 && porValor[0][1] > 0) {
    const [m, valor, n] = porValor[0];
    const tot = porValor.reduce((a, x) => a + x[1], 0);
    A.push({
      id: 'motivoValor',
      nivel: 'atencao',
      temas: ['motivos', 'financeiro'],
      titulo: 'Motivo que mais custa em valor devolvido',
      descricao: `${comId(m)} soma ${fmtMoeda(valor)} em NFs devolvidas (${fmtPct(valor / (tot || 1), 0)} do valor devolvido) em ${n} ocorrência(s).`,
      destaque: fmtMoeda(valor),
      linhas: porValor.slice(0, 5).map(([mm, v2, q]) => [mm, `${fmtMoeda(v2)} · ${q} ocorrência(s)`]),
      recomendacao: revisarSetor(m),
      novo: true,
    });
  }
  // Motivo em alta: segunda metade dos dias × primeira metade.
  const diasDev = [...new Set(fd.map((x) => x.data))].sort();
  if (diasDev.length >= 4) {
    const meio = diasDev[Math.floor(diasDev.length / 2)];
    const subindo = [...motivos]
      .map(([m, xs]) => ({ m, a: xs.filter((x) => x.data < meio).length, b: xs.filter((x) => x.data >= meio).length }))
      .filter((x) => x.b >= 3 && x.b >= Math.max(1, x.a) * 2)
      .sort((x, y) => y.b - y.a - (x.b - x.a));
    if (subindo.length) {
      A.push({
        id: 'motivoAlta',
        nivel: 'atencao',
        temas: ['motivos', 'padroes'],
        titulo: 'Motivos em alta no período',
        descricao: `${subindo.length} motivo(s) dobraram ou mais da primeira para a segunda metade do período (a partir de ${fmtData(meio)}).`,
        destaque: fmtNum(subindo.length),
        linhas: subindo.slice(0, 5).map((x) => [x.m, `${x.a} → ${x.b} ocorrência(s)`]),
        recomendacao: revisarSetor(subindo[0].m),
        novo: true,
      });
    }
  }
  // Motivo concentrado numa rota (problema local) × espalhado por muitas rotas (problema estrutural).
  for (const [m, xs] of motivos) {
    if (xs.length < 3) continue;
    const [rota, n] = contar(xs.filter((x) => x.rota), (x) => x.rota)[0] ?? ['', 0];
    const nRotas = new Set(xs.map((x) => x.rota).filter(Boolean)).size;
    if (rota && n / xs.length >= 0.6) {
      A.push({
        id: `motivoLocal-${m}`,
        nivel: 'atencao',
        temas: ['motivos', 'rotas'],
        titulo: 'Motivo concentrado em uma rota',
        descricao: `${n} de ${xs.length} ocorrências de "${m}" foram na rota ${rota}. É um problema local da rota, não do processo como um todo.`,
        destaque: `${n} de ${xs.length}`,
        recomendacao: `Revisar a rota ${rota} (clientes, horários e equipe) com foco em "${m}".`,
        novo: true,
      });
    } else if (nRotas >= 5) {
      A.push({
        id: `motivoEspalhado-${m}`,
        nivel: 'info',
        temas: ['motivos'],
        titulo: 'Motivo espalhado por várias rotas',
        descricao: `"${m}" apareceu em ${nRotas} rotas diferentes (${xs.length} ocorrências). Por não ser localizado, aponta para o processo, não para uma rota ou equipe.`,
        destaque: `${nRotas} rotas`,
        recomendacao: revisarSetor(m),
        novo: true,
      });
    }
  }
  // Mesmo motivo repetido no mesmo cliente.
  const cliMotivo = contar(fd.filter((x) => x.cliente && x.motivo), (x) => `${x.cliente}\u0000${x.motivo}`).filter(([, n]) => n >= 2);
  if (cliMotivo.length) {
    A.push({
      id: 'motivoCliente',
      nivel: 'atencao',
      temas: ['motivos', 'clientes'],
      titulo: 'Mesmo motivo se repetindo no mesmo cliente',
      descricao: `${cliMotivo.length} combinação(ões) de cliente e motivo aconteceram 2 vezes ou mais no período: o problema não foi resolvido entre uma entrega e outra.`,
      destaque: fmtNum(cliMotivo.length),
      linhas: cliMotivo.slice(0, 5).map(([k, n]) => {
        const [cli, m] = k.split('\u0000');
        return [cli, `${m} · ${n} vez(es)`];
      }),
      recomendacao: 'Tratar a causa com o cliente (ou o RCA) antes da próxima entrega.',
      novo: true,
    });
  }
  const clientes = contar(fd.filter((x) => x.cliente), (x) => x.cliente).filter(([, n]) => n >= 2);
  if (clientes.length) {
    A.push({
      id: 'clientes',
      nivel: 'atencao',
      temas: ['clientes', 'devolucoes'],
      titulo: 'Clientes com mais devoluções',
      descricao: `${clientes.length} cliente(s) tiveram 2 ou mais devoluções no período. Vale checar cadastro, endereço e horário de recebimento.`,
      destaque: fmtNum(clientes[0][1]),
      linhas: clientes.slice(0, 5).map(([x, n]) => [x, `${n} devolução(ões) · ${textoMotivos(fd.filter((d) => d.cliente === x))}`]),
    });
  }
  // Cliente de importância fiscal com problemas recorrentes (pedido de 24/11/2026). O valor de referência é o das
  // NFs do cliente na base de devoluções (as entradas do Fusion guardam só o código do cliente, sem o nome).
  // Cruza também com motoristas e rotas: problema com várias equipes aponta para o cliente, não para a equipe.
  const porCliente = new Map<string, { n: number; nfs: Map<string, number>; motoristas: Set<string>; rotas: Set<string>; canc: number }>();
  for (const x of fd) {
    if (!x.cliente) continue;
    const a = porCliente.get(x.cliente) ?? { n: 0, nfs: new Map(), motoristas: new Set(), rotas: new Set(), canc: 0 };
    a.n++;
    a.nfs.set(x.nf, Math.max(a.nfs.get(x.nf) ?? 0, x.valor));
    if (x.motorista) a.motoristas.add(x.motorista);
    if (x.rota) a.rotas.add(x.rota);
    if (x.tratativa === 'CANCELAR') a.canc++;
    porCliente.set(x.cliente, a);
  }
  const valorCliente = (a: { nfs: Map<string, number> }) => [...a.nfs.values()].reduce((s2, x) => s2 + x, 0);
  const valoresCli = [...porCliente.values()].map(valorCliente).sort((a, b) => b - a);
  if (valoresCli.length >= 4) {
    // Alto valor: o décimo de maior valor (pelo menos o maior) e acima de 2× a média por cliente.
    const corte = Math.max(valoresCli[Math.max(0, Math.ceil(valoresCli.length / 10) - 1)], media(valoresCli) * 2);
    const importantes = [...porCliente]
      .filter(([, a]) => a.n >= 2 && valorCliente(a) >= corte)
      .sort((a, b) => valorCliente(b[1]) - valorCliente(a[1]))
      .slice(0, 5);
    for (const [cli, a] of importantes) {
      const valor = valorCliente(a);
      const variasEquipes = a.motoristas.size >= 2;
      A.push({
        id: `clienteValor-${cli}`,
        nivel: a.canc > 0 || a.n >= 3 ? 'critico' : 'atencao',
        temas: ['clientes', 'devolucoes', 'financeiro'],
        titulo: 'Cliente de alto valor com problemas recorrentes',
        descricao:
          `${cli} teve ${a.n} devolução(ões) no período, com ${fmtMoeda(valor)} em NFs, entre os clientes de maior valor fiscal.` +
          (variasEquipes
            ? ` Os problemas aconteceram com ${a.motoristas.size} motoristas diferentes, o que aponta para o cliente (recebimento, cadastro ou pedido), não para a equipe.`
            : a.motoristas.size === 1
              ? ' Todas as ocorrências foram com o mesmo motorista: vale olhar a equipe também.'
              : ''),
        destaque: fmtMoeda(valor),
        linhas: [
          ['Devoluções', `${a.n} (${a.canc} cancelamento(s), ${a.n - a.canc} reentrega(s))`],
          ['NFs distintas', `${a.nfs.size} · ticket médio ${fmtMoeda(valor / (a.nfs.size || 1))}`],
          ['Rotas', [...a.rotas].slice(0, 4).join(', ') || '—'],
          ['Motoristas', fmtNum(a.motoristas.size)],
          ['Motivos', textoMotivos(fd.filter((x) => x.cliente === cli)).replace(/^motivo: /, '')],
        ],
        recomendacao: variasEquipes
          ? `Revisar com o comercial/RCA o recebimento e o cadastro de ${cli}. ${recomendar('o cliente', fd.filter((x) => x.cliente === cli))}`
          : recomendar(`as entregas para ${cli}`, fd.filter((x) => x.cliente === cli)),
        novo: true,
      });
    }
  }

  // Setor que concentra o valor devolvido.
  const valorDev = fd.reduce((a, x) => a + x.valor, 0);
  if (valorDev > 0) {
    const porSetor = new Map<string, number>();
    for (const x of fd) porSetor.set(x.setor || '(sem setor)', (porSetor.get(x.setor || '(sem setor)') ?? 0) + x.valor);
    const [setor, valor] = [...porSetor].sort((a, b) => b[1] - a[1])[0];
    if (valor / valorDev >= 0.4 && porSetor.size > 1) {
      A.push({
        id: 'setorValor',
        nivel: 'atencao',
        temas: ['devolucoes', 'financeiro'],
        titulo: 'Um setor concentra o valor devolvido',
        descricao: `${setor} responde por ${fmtPct(valor / valorDev, 0)} do valor das devoluções do período (${fmtMoeda(valor)} de ${fmtMoeda(valorDev)}).`,
        destaque: fmtPct(valor / valorDev, 0),
        novo: true,
      });
    }
  }
  // Devoluções × entradas.
  if (fin.total.entradas > 0 && valorDev / fin.total.entradas >= 0.05) {
    A.push({
      id: 'devEntradas',
      nivel: valorDev / fin.total.entradas >= 0.1 ? 'critico' : 'atencao',
      temas: ['devolucoes', 'financeiro'],
      titulo: 'Valor devolvido alto frente às entradas',
      descricao: `As NFs devolvidas somam ${fmtMoeda(valorDev)}, o equivalente a ${fmtPct(valorDev / fin.total.entradas, 1)} das entradas do período (${fmtMoeda(fin.total.entradas)}).`,
      destaque: fmtPct(valorDev / fin.total.entradas, 1),
      novo: true,
    });
  }

  // ============ Padrões no tempo
  const porDia = porGrupo(fe, (e) => e.data).sort((a, b) => a.chave.localeCompare(b.chave));
  // Semana do mês com pico de pedidos (pedidos por dia de operação, para não favorecer semanas mais longas).
  const meses = [...new Set(dias.map((d) => d.slice(0, 7)))];
  const picoPorMes: { mes: string; semana: number; porDia: number; resto: number }[] = [];
  for (const mes of meses) {
    const m = new Map<number, { ped: number; dias: number }>();
    for (const g of porDia.filter((x) => x.chave.startsWith(mes))) {
      const w = semanaDoMes(g.chave);
      const a = m.get(w) ?? { ped: 0, dias: 0 };
      a.ped += g.pedidos;
      a.dias++;
      m.set(w, a);
    }
    if (m.size < 3) continue;
    const lista = [...m].map(([w, x]) => ({ w, porDia: x.ped / x.dias }));
    const top = lista.sort((a, b) => b.porDia - a.porDia)[0];
    picoPorMes.push({ mes, semana: top.w, porDia: top.porDia, resto: media(lista.slice(1).map((x) => x.porDia)) });
  }
  if (picoPorMes.length >= 2) {
    const [semana, vezes] = contar(picoPorMes, (x) => String(x.semana))[0];
    if (vezes >= 2 && vezes / picoPorMes.length >= 0.6) {
      A.push({
        id: 'semanaMes',
        nivel: 'atencao',
        temas: ['padroes'],
        titulo: `Pico de pedidos na semana ${semana} do mês`,
        descricao: `Em ${vezes} de ${picoPorMes.length} meses, a semana ${semana} teve o maior volume de pedidos por dia. Vale reforçar equipe e frota nesse período.`,
        destaque: `${vezes} de ${picoPorMes.length}`,
        linhas: picoPorMes.map((x) => [x.mes.split('-').reverse().join('/'), `semana ${x.semana}: ${fmtNum(Math.round(x.porDia))} pedidos/dia (demais: ${fmtNum(Math.round(x.resto))})`]),
        novo: true,
      });
    }
  } else if (picoPorMes.length === 1) {
    const x = picoPorMes[0];
    if (x.resto > 0 && x.porDia / x.resto >= 1.1) {
      A.push({
        id: 'semanaMes',
        nivel: 'info',
        temas: ['padroes'],
        titulo: `Semana ${x.semana} com o maior volume do mês`,
        descricao: `A semana ${x.semana} teve ${fmtNum(Math.round(x.porDia))} pedidos por dia, ${fmtPct(x.porDia / x.resto - 1, 0)} acima das demais semanas. Com mais meses no filtro, o sistema confere se o pico se repete.`,
        destaque: `+${fmtPct(x.porDia / x.resto - 1, 0)}`,
        novo: true,
      });
    }
  }
  // Dia da semana de menor pontualidade & entrega (precisa de ao menos 2 ocorrências de cada dia).
  const porDiaSemana = new Map<number, Entrega[]>();
  for (const e of fe) {
    const w = diaSemana(e.data);
    if (!porDiaSemana.has(w)) porDiaSemana.set(w, []);
    porDiaSemana.get(w)!.push(e);
  }
  const semanaValida = [...porDiaSemana].filter(([, ops]) => new Set(ops.map((e) => e.data)).size >= 2);
  if (semanaValida.length >= 3 && efGeral !== null) {
    const efs = semanaValida.map(([w, ops]) => ({ w, ef: efDe(ops) ?? 1, ped: consolidar(ops).pedidos / new Set(ops.map((e) => e.data)).size }));
    const pior = [...efs].sort((a, b) => a.ef - b.ef)[0];
    if (efGeral - pior.ef >= 0.015) {
      A.push({
        id: 'diaSemana',
        nivel: 'atencao',
        temas: ['padroes', 'eficiencia'],
        titulo: `${DIA_SEMANA[pior.w][0].toUpperCase()}${DIA_SEMANA[pior.w].slice(1)} é o dia de menor pontualidade & entrega`,
        descricao: `Nas ${DIA_SEMANA[pior.w]}s do período a pontualidade & entrega foi ${fmtPct(pior.ef)}, ${pp(efGeral - pior.ef)} abaixo da média. O padrão se repete em mais de uma semana.`,
        destaque: fmtPct(pior.ef),
        linhas: efs.sort((a, b) => a.w - b.w).map((x) => [DIA_SEMANA[x.w], `${fmtPct(x.ef)} · ${fmtNum(Math.round(x.ped))} pedidos/dia`]),
        novo: true,
      });
    }
  }
  // Volume × pontualidade & entrega: dias acima da mediana de pedidos × dias abaixo.
  if (porDia.length >= 4) {
    const ped = porDia.map((x) => x.pedidos).sort((a, b) => a - b);
    const mediana = ped[Math.floor(ped.length / 2)];
    const altos = porDia.filter((x) => x.pedidos >= mediana);
    const baixos = porDia.filter((x) => x.pedidos < mediana);
    const efA = eficiencia(altos.reduce((a, x) => a + x.realizadas, 0), altos.reduce((a, x) => a + x.pedidos, 0));
    const efB = eficiencia(baixos.reduce((a, x) => a + x.realizadas, 0), baixos.reduce((a, x) => a + x.pedidos, 0));
    if (efA !== null && efB !== null && efB - efA >= 0.01) {
      A.push({
        id: 'volumeEficiencia',
        nivel: 'atencao',
        temas: ['padroes', 'eficiencia'],
        titulo: 'A pontualidade & entrega cai nos dias de maior volume',
        descricao: `Nos dias com ${fmtNum(mediana)} pedidos ou mais, a pontualidade & entrega foi ${fmtPct(efA)}; nos dias mais leves, ${fmtPct(efB)} (${pp(efB - efA)} de diferença). A operação perde qualidade quando o volume sobe.`,
        destaque: `−${pp(efB - efA)}`,
        novo: true,
      });
    }
  }
  // Altas e baixas de volume (dias com 30% acima ou abaixo da média de pedidos).
  if (porDia.length >= 3) {
    const m = media(porDia.map((x) => x.pedidos));
    const picos = porDia.filter((x) => x.pedidos >= m * 1.3);
    const quedas = porDia.filter((x) => x.pedidos <= m * 0.7);
    if (picos.length || quedas.length) {
      A.push({
        id: 'altasBaixas',
        nivel: 'info',
        temas: ['padroes'],
        titulo: 'Altas e baixas de volume',
        descricao: `A média do período é de ${fmtNum(Math.round(m))} pedidos por dia. ${picos.length} dia(s) ficaram 30% acima e ${quedas.length} dia(s) 30% abaixo.`,
        destaque: `${picos.length} ↑ · ${quedas.length} ↓`,
        linhas: [...picos.map((x) => [fmtData(x.chave), `alta: ${fmtNum(x.pedidos)} pedidos (+${fmtPct(x.pedidos / m - 1, 0)}) · pontualidade & entrega ${fmtPct(x.eficiencia)}`] as [string, string]),
          ...quedas.map((x) => [fmtData(x.chave), `baixa: ${fmtNum(x.pedidos)} pedidos (−${fmtPct(1 - x.pedidos / m, 0)}) · pontualidade & entrega ${fmtPct(x.eficiencia)}`] as [string, string])].slice(0, 8),
        novo: true,
      });
    }
    // Queda brusca de pontualidade & entrega de um dia para o seguinte.
    let pior: { de: string; para: string; a: number; b: number } | null = null;
    for (let i = 1; i < porDia.length; i++) {
      const a = porDia[i - 1].eficiencia;
      const b = porDia[i].eficiencia;
      if (a === null || b === null) continue;
      if (a - b >= 0.03 && (!pior || a - b > pior.a - pior.b)) pior = { de: porDia[i - 1].chave, para: porDia[i].chave, a, b };
    }
    if (pior) {
      A.push({
        id: 'quedaBrusca',
        nivel: 'atencao',
        temas: ['padroes', 'eficiencia'],
        titulo: `Queda brusca de pontualidade & entrega em ${fmtData(pior.para)}`,
        descricao: `A pontualidade & entrega caiu de ${fmtPct(pior.a)} em ${fmtData(pior.de)} para ${fmtPct(pior.b)} em ${fmtData(pior.para)} (${pp(pior.a - pior.b)}), a maior queda de um dia para o outro no período.`,
        destaque: `−${pp(pior.a - pior.b)}`,
        novo: true,
      });
    }
  }

  // ============ Custos cruzados
  const rotasFin = [...fin.porRota.values()].filter((r) => r.entradas > 0);
  const pctCustoGeral = fin.total.entradas > 0 ? fin.total.custo / fin.total.entradas : null;
  if (pctCustoGeral !== null) {
    const efRota = new Map(rotas.map((r) => [r.chave, r]));
    const carasRuins = rotasFin
      .filter((r) => r.custo / r.entradas >= pctCustoGeral * 1.5 && (efRota.get(r.rota)?.eficiencia ?? 1) < META_EFICIENCIA)
      .sort((a, b) => b.custo / b.entradas - a.custo / a.entradas);
    if (carasRuins.length) {
      A.push({
        id: 'carasRuins',
        nivel: 'critico',
        temas: ['financeiro', 'rotas', 'eficiencia'],
        titulo: 'Rotas caras e abaixo da meta',
        descricao: `${carasRuins.length} rota(s) gastam proporcionalmente 50% mais que a média (custo de ${fmtPct(pctCustoGeral)} das entradas no período) e ainda ficaram abaixo da meta de pontualidade & entrega.`,
        destaque: fmtNum(carasRuins.length),
        linhas: carasRuins.slice(0, 5).map((r) => [r.rota, `custo ${fmtPct(r.custo / r.entradas)} das entradas · pontualidade & entrega ${fmtPct(efRota.get(r.rota)?.eficiencia ?? null)} · ${textoMotivos(devsDasOps(opsDaRota(r.rota)))}`]),
        recomendacao: `Revisar custo e operação de ${carasRuins[0].rota}. ${recomendar('a rota', devsDasOps(opsDaRota(carasRuins[0].rota)))}`,
        novo: true,
      });
    }
    // Custo por pedido entregue muito acima da média.
    const realizadasRota = new Map(rotas.map((r) => [r.chave, r.realizadas]));
    const realizadasTot = rotas.reduce((a, r) => a + r.realizadas, 0);
    const custoRotas = [...fin.porRota.values()].reduce((a, r) => a + r.custo, 0);
    const cpeMedio = realizadasTot ? custoRotas / realizadasTot : 0;
    const caras = [...fin.porRota.values()]
      .map((r) => ({ rota: r.rota, cpe: (realizadasRota.get(r.rota) ?? 0) ? r.custo / realizadasRota.get(r.rota)! : 0 }))
      .filter((r) => cpeMedio > 0 && r.cpe >= cpeMedio * 1.5)
      .sort((a, b) => b.cpe - a.cpe);
    if (caras.length) {
      A.push({
        id: 'custoEntrega',
        nivel: 'atencao',
        temas: ['financeiro', 'rotas'],
        titulo: 'Custo por entrega acima da média',
        descricao: `O custo médio por pedido entregue é de ${fmtMoeda(cpeMedio)}. ${caras.length} rota(s) custaram 50% ou mais acima disso por entrega.`,
        destaque: fmtNum(caras.length),
        linhas: caras.slice(0, 5).map((r) => [r.rota, `${fmtMoeda(r.cpe)} por entrega (${fmtPct(r.cpe / cpeMedio - 1, 0)} acima)`]),
        novo: true,
      });
    }
    // Dias com custo desproporcional às entradas.
    const diasFin = [...fin.porDia].filter(([, x]) => x.entradas > 0).sort(([a], [b]) => a.localeCompare(b));
    if (diasFin.length >= 3) {
      const ruins = diasFin.filter(([, x]) => x.custo / x.entradas >= pctCustoGeral + 0.05);
      if (ruins.length) {
        A.push({
          id: 'diasCusto',
          nivel: 'atencao',
          temas: ['financeiro', 'padroes'],
          titulo: 'Dias com custo desproporcional às entradas',
          descricao: `No período, o custo foi ${fmtPct(pctCustoGeral)} das entradas. Em ${ruins.length} dia(s) passou disso em 5 p.p. ou mais: custo alto para o que entrou.`,
          destaque: fmtNum(ruins.length),
          linhas: ruins.slice(0, 6).map(([d, x]) => [fmtData(d), `custo ${fmtPct(x.custo / x.entradas)} das entradas · ${fmtMoeda(x.custo)} de ${fmtMoeda(x.entradas)}`]),
          novo: true,
        });
      }
      // Custo subindo enquanto as entradas caem (primeira × segunda metade dos dias).
      if (diasFin.length >= 4) {
        const meio = Math.floor(diasFin.length / 2);
        const soma = (xs: typeof diasFin, k: 'custo' | 'entradas') => media(xs.map(([, x]) => x[k]));
        const c1 = soma(diasFin.slice(0, meio), 'custo'), c2 = soma(diasFin.slice(meio), 'custo');
        const e1 = soma(diasFin.slice(0, meio), 'entradas'), e2 = soma(diasFin.slice(meio), 'entradas');
        if (c1 > 0 && e1 > 0 && c2 / c1 >= 1.05 && e2 / e1 <= 0.95) {
          A.push({
            id: 'custoSobe',
            nivel: 'critico',
            temas: ['financeiro', 'padroes'],
            titulo: 'Custo subindo enquanto as entradas caem',
            descricao: `Da primeira para a segunda metade do período, o custo médio por dia subiu ${fmtPct(c2 / c1 - 1, 0)} e as entradas por dia caíram ${fmtPct(1 - e2 / e1, 0)}.`,
            destaque: `+${fmtPct(c2 / c1 - 1, 0)} / −${fmtPct(1 - e2 / e1, 0)}`,
            linhas: [
              ['Custo por dia', `${fmtMoeda(c1)} → ${fmtMoeda(c2)}`],
              ['Entradas por dia', `${fmtMoeda(e1)} → ${fmtMoeda(e2)}`],
            ],
            novo: true,
          });
        }
      }
    }
  }

  // ============ Comparações entre dois pontos dentro do período (pedido de 24/11/2026)
  // A. Mesma rota em dias seguidos (dias em que a rota operou): a maior queda de cada rota, com o porquê.
  const quedasRota: { rota: string; d1: string; d2: string; a: number; b: number; motivo: [string, string][] }[] = [];
  for (const r of rotas) {
    const ops = opsDaRota(r.chave);
    const diasR = [...new Set(ops.map((e) => e.data))].sort();
    let pior: (typeof quedasRota)[number] | null = null;
    for (let i = 1; i < diasR.length; i++) {
      const oa = ops.filter((e) => e.data === diasR[i - 1]);
      const ob = ops.filter((e) => e.data === diasR[i]);
      const ta = consolidar(oa), tb = consolidar(ob);
      if (ta.pedidos < 5 || tb.pedidos < 5 || ta.eficiencia === null || tb.eficiencia === null) continue;
      if (ta.eficiencia - tb.eficiencia >= 0.05 && (!pior || ta.eficiencia - tb.eficiencia > pior.a - pior.b)) {
        pior = {
          rota: r.chave, d1: diasR[i - 1], d2: diasR[i], a: ta.eficiencia, b: tb.eficiencia,
          motivo: explicar({ rotulo: '', fe: oa, fd: devsDe(oa, fd) }, { rotulo: '', fe: ob, fd: devsDe(ob, fd) }, true),
        };
      }
    }
    if (pior) quedasRota.push(pior);
  }
  if (quedasRota.length) {
    quedasRota.sort((x, y) => y.a - y.b - (x.a - x.b));
    const top = quedasRota[0];
    A.push({
      id: 'rotaDiasSeguidos',
      nivel: top.a - top.b >= 0.15 ? 'critico' : 'atencao',
      temas: ['comparacoes', 'rotas', 'eficiencia'],
      titulo: 'Mesma rota, dias seguidos: queda de pontualidade & entrega',
      descricao: `${quedasRota.length} rota(s) caíram 5 p.p. ou mais de uma operação para a seguinte. A maior foi ${top.rota}: ${fmtPct(top.a)} em ${fmtData(top.d1)} → ${fmtPct(top.b)} em ${fmtData(top.d2)}.`,
      destaque: `−${pp(top.a - top.b)}`,
      linhas: quedasRota.slice(0, 5).map((q) => [q.rota, `${fmtData(q.d1)} ${fmtPct(q.a)} → ${fmtData(q.d2)} ${fmtPct(q.b)} · ${q.motivo.map(([, t]) => t).join('; ') || 'sem diferença clara de volume, equipe ou motivo'}`]),
      recomendacao: recomendarComparacao(`a rota ${top.rota} em ${fmtData(top.d2)}`, top.motivo),
    });
  }
  // B. Mesmo dia da semana em semanas seguidas.
  const diasSet = new Set(dias);
  let piorSemana: { d1: string; d2: string; a: number; b: number } | null = null;
  for (const d2 of dias) {
    const t = new Date(`${d2}T12:00:00Z`);
    t.setUTCDate(t.getUTCDate() - 7);
    const d1 = t.toISOString().slice(0, 10);
    if (!diasSet.has(d1)) continue;
    const a = efDe(fe.filter((e) => e.data === d1)), b = efDe(fe.filter((e) => e.data === d2));
    if (a !== null && b !== null && a - b >= 0.03 && (!piorSemana || a - b > piorSemana.a - piorSemana.b)) piorSemana = { d1, d2, a, b };
  }
  if (piorSemana) {
    const { d1, d2, a, b } = piorSemana;
    const pa = { rotulo: fmtData(d1), fe: fe.filter((e) => e.data === d1), fd: fd.filter((x) => x.data === d1) };
    const pb = { rotulo: fmtData(d2), fe: fe.filter((e) => e.data === d2), fd: fd.filter((x) => x.data === d2) };
    const motivo = explicar(pa, pb, false);
    A.push({
      id: 'diaSemanaSeguida',
      nivel: a - b >= 0.06 ? 'critico' : 'atencao',
      temas: ['comparacoes', 'eficiencia', 'padroes'],
      titulo: `${DIA_SEMANA[diaSemana(d2)][0].toUpperCase()}${DIA_SEMANA[diaSemana(d2)].slice(1)} contra a da semana anterior`,
      descricao: `A pontualidade & entrega foi de ${fmtPct(a)} em ${fmtData(d1)} para ${fmtPct(b)} em ${fmtData(d2)}, o mesmo dia da semana seguinte (${pp(a - b)}).`,
      destaque: `−${pp(a - b)}`,
      linhas: motivo,
      recomendacao: recomendarComparacao(`a operação de ${fmtData(d2)}`, motivo),
    });
  }
  // C. Mesmo mês em anos diferentes (quando o filtro cobre os dois, ex.: todo o histórico).
  const mesesFe = [...new Set(fe.map((e) => e.mes))].sort();
  const ultimoMes = mesesFe[mesesFe.length - 1];
  const mesAno = ultimoMes ? `${Number(ultimoMes.slice(0, 4)) - 1}${ultimoMes.slice(4)}` : '';
  if (ultimoMes && mesesFe.includes(mesAno)) {
    const pa = { rotulo: mesAno, fe: fe.filter((e) => e.mes === mesAno), fd: fd.filter((x) => x.mes === mesAno) };
    const pb = { rotulo: ultimoMes, fe: fe.filter((e) => e.mes === ultimoMes), fd: fd.filter((x) => x.mes === ultimoMes) };
    A.push(...compararPontos(pb, pa, 'mesmoMesAno', `o mesmo mês de ${mesAno.slice(0, 4)}`));
  }

  // ============ Vales
  const faixa =(e: number | null) => (e === null ? '—' : `${fmtPct(e)} (${(semaforo(e) ?? '').toLowerCase()})`);
  if (im.geral.antes !== null && semaforo(im.geral.antes) !== semaforo(im.geral.depois)) {
    A.push({
      id: 'valesGeral',
      nivel: 'critico',
      temas: ['vales', 'eficiencia'],
      titulo: 'Na ponderada, os vales mudam a faixa da pontualidade & entrega do período',
      descricao: `Só pedidos (oficial): ${faixa(im.geral.antes)}. Ponderada com os vales: ${faixa(im.geral.depois)}.`,
      destaque: `${fmtPct(im.geral.antes)} → ${fmtPct(im.geral.depois)}`,
    });
  }
  if (im.mudaramFaixa.length) {
    A.push({
      id: 'valesFaixa',
      nivel: 'atencao',
      temas: ['vales', 'rotas'],
      titulo: 'Rotas que mudam de faixa na ponderada com os vales',
      descricao: `${im.mudaramFaixa.length} rota(s) trocam de cor no semáforo quando os vales entram na conta.`,
      destaque: fmtNum(im.mudaramFaixa.length),
      linhas: im.mudaramFaixa.slice(0, 5).map((r) => [r.rota, `${fmtPct(r.antes)} → ${fmtPct(r.depois)} · ${r.vales} vale(s), ${r.valesRealizados} realizado(s)`]),
    });
  }
  const naoFeitos = [...v.porRota.values()].map((r) => [r.rota, r.vales - r.sim] as const).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
  if (naoFeitos.length) {
    A.push({
      id: 'valesNaoFeitos',
      nivel: 'atencao',
      temas: ['vales', 'rotas'],
      titulo: 'Rotas com vales não realizados',
      descricao: `${naoFeitos.length} rota(s) deixaram 2 ou mais vales sem realização no período.`,
      destaque: fmtNum(naoFeitos.length),
      linhas: naoFeitos.slice(0, 5).map(([r, n]) => [r, `${n} vale(s) sem realização`]),
    });
  }
  const terceira = v.lista.filter((x) => x.ida >= 3);
  if (terceira.length) {
    A.push({
      id: 'valesIda',
      nivel: 'atencao',
      temas: ['vales', 'clientes'],
      titulo: 'Vales na 3ª ida ou mais',
      descricao: `${terceira.length} vale(s) precisaram de três idas ou mais ao cliente.`,
      destaque: fmtNum(terceira.length),
      linhas: terceira.slice(0, 5).map((x) => [`${x.codigo} · ${x.cliente}`, `${x.ida}ª ida em ${fmtData(x.data)}`]),
    });
  }
  const semPlaca = v.lista.filter((x) => !x.placa).length;
  if (semPlaca) {
    A.push({
      id: 'valesSemPlaca',
      nivel: 'info',
      temas: ['vales', 'equipe'],
      titulo: 'Vales sem placa: rota não informada pelo motorista',
      descricao: `${semPlaca} vale(s) sem placa. A placa não foi repassada para o controle, então a rota se perdeu. Eles entram nos totais, mas sem rota específica.`,
      destaque: fmtNum(semPlaca),
    });
  }

  return A.sort((a, b) => ORDEM_NIVEL.indexOf(a.nivel) - ORDEM_NIVEL.indexOf(b.nivel));
}

// ------------------------------------------------------------------ tela
/** Tipo do alerta para o feedback: o id sem o sufixo da instância (ex.: "motorista-Fulano" → "motorista"). */
export const tipoDoAlerta = (a: AlertaFeed) => a.id.split('-')[0];
const DESCER: Record<Nivel, Nivel> = { critico: 'atencao', atencao: 'info', info: 'info' };
/**
 * Como o feedback mexe no feed (placar = úteis − pouco úteis do tipo, todos os usuários, últimos 180 dias):
 * - placar ≥ 2: mais destaque (sobe no feed dentro do nível e mostra até 5 alertas do tipo);
 * - placar ≤ −2: menos destaque (desce um nível, vai para o fim e mostra só 1 alerta do tipo);
 * - placar ≤ −4: some do feed (fica em "ocultos pelo feedback", dá para abrir).
 * Sem voto suficiente: até 3 alertas do tipo.
 */
function aplicarFeedback(alertas: AlertaFeed[], placar: PlacarFeedback['placar']) {
  const nota = (t: string) => (placar[t]?.util ?? 0) - (placar[t]?.pouco ?? 0);
  const porTipo = new Map<string, number>();
  const visiveis: (AlertaFeed & { ajuste?: 'mais' | 'menos' })[] = [];
  const ocultos: AlertaFeed[] = [];
  for (const a of alertas) {
    const t = tipoDoAlerta(a);
    const n = nota(t);
    if (n <= -4) {
      ocultos.push(a);
      continue;
    }
    const usado = porTipo.get(t) ?? 0;
    if (usado >= (n >= 2 ? 5 : n <= -2 ? 1 : 3)) continue;
    porTipo.set(t, usado + 1);
    visiveis.push(n >= 2 ? { ...a, ajuste: 'mais' } : n <= -2 ? { ...a, nivel: DESCER[a.nivel], ajuste: 'menos' } : a);
  }
  const peso = (a: { ajuste?: 'mais' | 'menos' }) => (a.ajuste === 'mais' ? 0 : a.ajuste === 'menos' ? 2 : 1);
  visiveis.sort((a, b) => ORDEM_NIVEL.indexOf(a.nivel) - ORDEM_NIVEL.indexOf(b.nivel) || peso(a) - peso(b));
  return { visiveis, ocultos };
}

export function FeedAlertas({ c, fin, vales, impacto }: { c: Contexto; fin: Fin; vales: Vales; impacto: Impacto }) {
  const base = useMemo(() => gerarAlertas(c, fin, vales, impacto), [c, fin, vales, impacto]);
  // Pontos de comparação fora do filtro: período anterior e o mesmo período um ano antes (só período único).
  const unico = chavesPeriodo(c.periodo).length === 1;
  const [refs, setRefs] = useState<Referencia[]>([]);
  useEffect(() => {
    setRefs([]);
    if (c.impressao || !unico) return;
    let vivo = true;
    fetch(`/api/monitoramento/alertas/comparacoes?visao=${c.visao}&periodo=${encodeURIComponent(c.periodo)}`)
      .then((r) => (r.ok ? r.json() : { referencias: [] }))
      .then((j: { referencias?: Referencia[] }) => vivo && setRefs(j.referencias ?? []))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [c.visao, c.periodo, c.impressao, unico]);
  const comparacoes = useMemo(() => {
    const atual: Ponto = { rotulo: fmtPeriodo(c.visao, c.periodo), fe: c.fe, fd: c.fd };
    return refs.flatMap((r) => {
      const f = aplicarFiltros({ entregas: r.entregas, devolucoes: r.devolucoes }, { ...(c.filtros ?? FILTROS_VAZIOS), visao: r.visao, periodo: r.periodo });
      const ref: Ponto = { rotulo: r.rotulo, fe: f.fe, fd: f.fd };
      const desc = r.tipo === 'anterior' ? { dia: 'o dia anterior', semana: 'a semana anterior', mes: 'o mês anterior' }[r.visao] : `o mesmo ${r.visao === 'mes' ? 'mês' : r.visao === 'semana' ? 'semana' : 'dia'} do ano anterior`;
      return compararPontos(atual, ref, r.tipo === 'anterior' ? 'compAnterior' : 'compAno', `${desc} (${r.rotulo})`);
    });
  }, [refs, c.fe, c.fd, c.visao, c.periodo, c.filtros]);

  // Feedback útil / pouco útil.
  const chaveFeedback = `${c.visao}:${c.periodo || 'todos'}`;
  const [placar, setPlacar] = useState<PlacarFeedback>({ placar: {}, meus: {} });
  useEffect(() => {
    if (c.impressao) return;
    let vivo = true;
    fetch(`/api/monitoramento/alertas/feedback?periodo=${encodeURIComponent(chaveFeedback)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: PlacarFeedback | null) => vivo && j?.placar && setPlacar(j))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [chaveFeedback, c.impressao]);
  const votar = (tipo: string, util: boolean) => {
    const antes = placar.meus[tipo];
    const novo = antes === util ? null : util;
    // Atualiza na hora e grava em seguida.
    setPlacar((p) => {
      const q = { ...(p.placar[tipo] ?? { util: 0, pouco: 0 }) };
      if (antes === true) q.util--;
      if (antes === false) q.pouco--;
      if (novo === true) q.util++;
      if (novo === false) q.pouco++;
      const meus = { ...p.meus };
      if (novo === null) delete meus[tipo];
      else meus[tipo] = novo;
      return { placar: { ...p.placar, [tipo]: q }, meus };
    });
    fetch('/api/monitoramento/alertas/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tipo, periodo: chaveFeedback, util: novo }) }).catch(() => undefined);
  };
  const [verOcultos, setVerOcultos] = useState(false);
  const todos = useMemo(() => [...comparacoes, ...base], [comparacoes, base]);
  const { visiveis, ocultos } = useMemo(() => (c.impressao ? { visiveis: todos, ocultos: [] } : aplicarFeedback(todos, placar.placar)), [todos, placar.placar, c.impressao]);
  const alertas: (AlertaFeed & { ajuste?: 'mais' | 'menos'; oculto?: boolean })[] = verOcultos ? [...visiveis, ...ocultos.map((a) => ({ ...a, oculto: true }))] : visiveis;

  const [niveis, setNiveis] = useState<Set<Nivel>>(new Set());
  const [temas, setTemas] = useState<Set<Tema>>(new Set());
  const [modo, setModo] = useState<'qualquer' | 'todas'>('qualquer');
  const alternar = <T,>(set: Set<T>, x: T) => {
    const n = new Set(set);
    if (n.has(x)) n.delete(x);
    else n.add(x);
    return n;
  };
  const filtrados = alertas.filter(
    (a) =>
      (!niveis.size || niveis.has(a.nivel)) &&
      (!temas.size || (modo === 'qualquer' ? a.temas.some((t) => temas.has(t)) : [...temas].every((t) => a.temas.includes(t)))),
  );
  const temasPresentes = (Object.keys(TEMAS) as Tema[]).filter((t) => alertas.some((a) => a.temas.includes(t)));
  const lista = c.impressao ? alertas : filtrados;

  return (
    <Painel titulo="Feed de alertas operacionais" sub="Pontos a serem destacados pela inteligência do sistema, cruzando indicadores, datas e custos do período">
      {!c.impressao && alertas.length > 0 && (
        <div className={s.feedFiltros}>
          <div className={s.feedGrupo}>
            <span className="rotulo">Nível</span>
            <div className={s.feedChips}>
              {ORDEM_NIVEL.map((n) => {
                const qtd = alertas.filter((a) => a.nivel === n).length;
                return (
                  <button key={n} type="button" aria-pressed={niveis.has(n)} disabled={!qtd} onClick={() => setNiveis(alternar(niveis, n))} style={{ ['--cor' as string]: NIVEIS[n].cor }}>
                    <i aria-hidden /> {NIVEIS[n].rotulo} ({qtd})
                  </button>
                );
              })}
            </div>
          </div>
          <div className={s.feedGrupo}>
            <span className="rotulo">Tema</span>
            <div className={s.feedChips}>
              {temasPresentes.map((t) => (
                <button key={t} type="button" aria-pressed={temas.has(t)} onClick={() => setTemas(alternar(temas, t))}>
                  {TEMAS[t]} ({alertas.filter((a) => a.temas.includes(t)).length})
                </button>
              ))}
            </div>
          </div>
          {temas.size > 1 && (
            <div className={s.feedGrupo}>
              <span className="rotulo">Combinar tags</span>
              <div className={s.ordem} role="group">
                <button aria-pressed={modo === 'qualquer'} onClick={() => setModo('qualquer')}>Qualquer uma</button>
                <button aria-pressed={modo === 'todas'} onClick={() => setModo('todas')}>Todas juntas</button>
              </div>
            </div>
          )}
          {(niveis.size > 0 || temas.size > 0) && (
            <button type="button" className={s.feedLimpar} onClick={() => { setNiveis(new Set()); setTemas(new Set()); }}>
              Limpar filtros
            </button>
          )}
          <span className={s.feedContagem}>
            {lista.length} de {alertas.length} alerta(s)
          </span>
        </div>
      )}

      {!c.fe.length && !c.fd.length ? (
        <div className={s.vazio}>Nenhum dado no filtro atual.</div>
      ) : !alertas.length ? (
        <div className={s.vazio}>Nenhum ponto de atenção no período.</div>
      ) : !lista.length ? (
        <div className={s.vazio}>Nenhum alerta com os filtros escolhidos.</div>
      ) : (
        <div className={s.feed}>
          {lista.map((a) => (
            <article key={a.id} className={s.feedItem} style={{ borderLeftColor: NIVEIS[a.nivel].cor }}>
              <div className={s.feedCab}>
                <span className={s.feedNivel} style={{ color: NIVEIS[a.nivel].cor, background: NIVEIS[a.nivel].bg }}>
                  {NIVEIS[a.nivel].rotulo}
                </span>
                {a.temas.map((t) => (
                  <span key={t} className={s.feedTag}>
                    {TEMAS[t]}
                  </span>
                ))}
                {a.ajuste === 'mais' && <span className={s.feedNovo}>Mais destaque pelo feedback</span>}
                {a.ajuste === 'menos' && <span className={s.feedNovo}>Menos destaque pelo feedback</span>}
                {a.oculto && <span className={s.feedNovo}>Oculto pelo feedback</span>}
              </div>
              <div className={s.feedTitulo}>
                <h4>{a.titulo}</h4>
                {a.destaque && <strong style={{ color: NIVEIS[a.nivel].cor }}>{a.destaque}</strong>}
              </div>
              <p className={s.feedDescricao}>{a.descricao}</p>
              {a.linhas && a.linhas.length > 0 && (
                <dl className={s.feedLinhas}>
                  {a.linhas.map(([r, v], i) => (
                    <div key={i}>
                      <dt>{r}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {a.recomendacao && (
                <p className={s.feedRecomendacao}>
                  <span className="rotulo">Recomendação</span> {a.recomendacao}
                </p>
              )}
              {!c.impressao && (
                <div className={s.feedVoto}>
                  <span>Este alerta foi útil?</span>
                  <button type="button" aria-pressed={placar.meus[tipoDoAlerta(a)] === true} onClick={() => votar(tipoDoAlerta(a), true)}>
                    Útil
                  </button>
                  <button type="button" aria-pressed={placar.meus[tipoDoAlerta(a)] === false} onClick={() => votar(tipoDoAlerta(a), false)}>
                    Pouco útil
                  </button>
                  {placar.placar[tipoDoAlerta(a)] && (placar.placar[tipoDoAlerta(a)].util > 0 || placar.placar[tipoDoAlerta(a)].pouco > 0) && (
                    <small>
                      este tipo: {placar.placar[tipoDoAlerta(a)].util} útil · {placar.placar[tipoDoAlerta(a)].pouco} pouco útil
                    </small>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {!c.impressao && ocultos.length > 0 && (
        <button type="button" className={s.expandir} onClick={() => setVerOcultos(!verOcultos)}>
          {verOcultos ? 'Esconder' : 'Mostrar'} {ocultos.length} alerta(s) oculto(s) pelo feedback
        </button>
      )}
    </Painel>
  );
}
