'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import d from '@/components/monitoramento/dashboard/dashboard.module.css';
import type { BaseVendas } from '@/lib/vendas/dados';
import {
  chaveEquipe,
  dataBR,
  falta,
  fmtP,
  fmtR2,
  GERENCIAS_COM_ABA,
  metaDoRecorte,
  NAO_CADASTRADA,
  NOME_RECORTE,
  nomeGerencia,
  nomeMes,
  ORDEM_GERENCIAS,
  SUPERVISOES_COM_ABA,
  type MembroEquipe,
  type Recorte,
} from '@/lib/vendas/regras';
import { COR_VENDAS, Kpi, Kpis, Secao, SeletorRecorte, Termometro } from './ui';
import s from './vendas.module.css';

/**
 * Parcial de Vendas (11/12/2026): recriação do artefato "Parcial de Vendas JAE". Pedidos de hoje no SIG2000 (lidos
 * ao vivo pelo servidor) contra a meta do dia = (meta do mês − faturado antes de hoje) ÷ dias úteis restantes,
 * contando hoje. Faturado e metas vêm do banco, os mesmos do Painel de Vendas.
 */

interface Pedidos {
  dia: string;
  lidoEm: string;
  pedidos: number;
  notas: number;
  semItens: number;
  antigos: number;
  /** Pedidos a faturar: [Padrão, Papel, nº]. */
  porVendedora: Record<string, [number, number, number]>;
  /** Faturados (notas de hoje): [Padrão, Papel, nº de notas]. */
  faturados: Record<string, [number, number, number]>;
}
type Equipes = Record<string, { s: string; g: string }>;

interface Linha extends MembroEquipe {
  /** Hoje = pedidos a faturar + faturados; aS/aP = só os pedidos a faturar. */
  hS: number;
  hP: number;
  aS: number;
  aP: number;
  fS: number;
  fP: number;
}
interface Grupo {
  nome: string;
  membros: Linha[];
}
interface Vals {
  m: number | null;
  f: number;
  h: number;
  /** Parte de h que são pedidos a faturar (o resto são notas de hoje). */
  a: number;
  pr: number | null;
  md: number | null;
  pd: number | null;
  /** Falta para a meta do dia (pedidos de hoje) e para a meta do mês (faturado). */
  fd: number | null;
  fm: number | null;
}

const ordemGer = (a: string, b: string) => {
  const ia = ORDEM_GERENCIAS.indexOf(a),
    ib = ORDEM_GERENCIAS.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'pt-BR');
};
const hojeDe = (l: Linha) => l.hS + l.hP;
const ordemLinha = (a: { h: number; t: number }, b: { h: number; t: number }) => b.h - a.h || b.t - a.t;
const soma = (ls: Linha[]) => ({ h: ls.reduce((x, l) => x + hojeDe(l), 0), t: ls.reduce((x, l) => x + hojeDe(l) + l.fS + l.fP, 0) });
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

type Aba = 'geral' | 'sup' | `g:${string}`;

export function ParcialVendas({ base, eq }: { base: BaseVendas; eq: Equipes }) {
  const [ped, setPed] = useState<Pedidos | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const [K, setK] = useState<Recorte>('T');

  const carregar = useCallback(async (agora: boolean) => {
    setLendo(true);
    setErro(null);
    try {
      const r = await fetch(`/api/vendas/pedidos${agora ? '?agora=1' : ''}`, { cache: 'no-store' });
      const j = await r.json().catch(() => ({ erro: `Resposta inválida do servidor (${r.status}).` }));
      if (!r.ok || j.erro) throw new Error(j.erro ?? `Erro ${r.status}`);
      setPed(j as Pedidos);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setLendo(false);
    }
  }, []);
  useEffect(() => {
    void carregar(false);
  }, [carregar]);

  // Dias úteis que faltam no mês, contando hoje.
  const rest = Math.max(1, base.du.tot - base.du.antesDeHoje);

  // Vendedoras: as do painel (com venda ou meta) + as que só têm pedido hoje.
  const linhas = useMemo(() => {
    const L: Linha[] = base.vend.map((v) => ({ n: v.n, s: v.s, g: v.g, hS: 0, hP: 0, aS: 0, aP: 0, fS: 0, fP: 0 }));
    const por = new Map(L.map((l, i) => [l.n, i]));
    for (const [i, cat, v] of base.fh) L[i][cat === 'P' ? 'fP' : 'fS'] += v;
    const somar = (m: Record<string, [number, number, number]> | undefined, aFaturar: boolean) => {
      for (const [nomeSig, [S, P]] of Object.entries(m ?? {})) {
        const k = chaveEquipe(nomeSig, eq) ?? nomeSig;
        let i = por.get(k);
        if (i === undefined) {
          const t = eq[k];
          i = L.push({ n: k, s: t?.s ?? 'SEM SUPERVISÃO', g: t?.g ?? NAO_CADASTRADA, hS: 0, hP: 0, aS: 0, aP: 0, fS: 0, fP: 0 }) - 1;
          por.set(k, i);
        }
        L[i].hS += S;
        L[i].hP += P;
        if (aFaturar) {
          L[i].aS += S;
          L[i].aP += P;
        }
      }
    };
    somar(ped?.porVendedora, true);
    somar(ped?.faturados, false);
    return L;
  }, [base, ped, eq]);

  const vals = useCallback(
    (ls: Linha[], KK: Recorte): Vals => {
      const meta = metaDoRecorte(
        ls.map((l) => l.n),
        linhas,
        base.metas,
        KK,
      );
      const h = ls.reduce((x, l) => x + (KK === 'T' ? l.hS + l.hP : KK === 'P' ? l.hP : l.hS), 0);
      const a = ls.reduce((x, l) => x + (KK === 'T' ? l.aS + l.aP : KK === 'P' ? l.aP : l.aS), 0);
      const f = ls.reduce((x, l) => x + (KK === 'T' ? l.fS + l.fP : KK === 'P' ? l.fP : l.fS), 0);
      const m = meta?.m ?? null;
      const md = m == null ? null : Math.max(0, (m - f) / rest);
      return { m, f, h, a, pr: m ? f / m : null, md, pd: md ? h / md : m != null && md === 0 ? 1 : null, fd: md == null ? null : falta(md, h), fm: m == null ? null : falta(m, f) };
    },
    [linhas, base.metas, rest],
  );

  // Estrutura: gerência → supervisão → vendedoras.
  const gerencias = useMemo(() => {
    const G = new Map<string, Map<string, Linha[]>>();
    for (const l of linhas) {
      const gs = G.get(l.g) ?? new Map<string, Linha[]>();
      G.set(l.g, gs);
      gs.set(l.s, [...(gs.get(l.s) ?? []), l]);
    }
    return [...G.keys()].sort(ordemGer).map((g) => ({
      nome: g,
      sups: [...G.get(g)!.entries()]
        .map(([sn, ls]): Grupo => ({ nome: sn, membros: ls.sort((a, b) => ordemLinha({ h: hojeDe(a), t: soma([a]).t }, { h: hojeDe(b), t: soma([b]).t })) }))
        .sort((a, b) => ordemLinha(soma(a.membros), soma(b.membros))),
    }));
  }, [linhas]);
  const daGerencia = (g: string) => linhas.filter((l) => l.g === g);

  const supLista = SUPERVISOES_COM_ABA.map(([g, sn, rot]) => {
    const sup = gerencias.find((x) => x.nome === g)?.sups.find((x) => x.nome === sn);
    return sup ? { chave: `${g}|${sn}`, g, sup, rot } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x);
  if (base.visao.tipo === 'supervisao') {
    // Supervisora: só a própria supervisão (mesmo que não esteja na lista de botões).
    supLista.length = 0;
    const sn = base.visao.nome;
    for (const g of gerencias) {
      const sup = g.sups.find((x) => x.nome === sn);
      if (sup) supLista.push({ chave: `${g.nome}|${sn}`, g: g.nome, sup, rot: SUPERVISOES_COM_ABA.find((x) => x[1] === sn)?.[2] ?? sn });
    }
  }

  const abas: Aba[] =
    base.visao.tipo === 'supervisao'
      ? ['sup']
      : base.visao.tipo === 'gerencia'
        ? [`g:${base.visao.nome}`]
        : ['geral', ...gerencias.filter((g) => GERENCIAS_COM_ABA.includes(g.nome) || g.nome === NAO_CADASTRADA).map((g) => `g:${g.nome}` as Aba), ...(supLista.length ? (['sup'] as Aba[]) : [])];
  const [abaSel, setAba] = useState<Aba>(abas[0]);
  const aba = abas.includes(abaSel) ? abaSel : abas[0];
  const [supSel, setSup] = useState('');
  // Ordenação pelo cabeçalho (16/12/2026): coluna 0 = nome, 1 a 8 = valores; clicar de novo inverte; o total fica embaixo.
  const [ord, setOrd] = useState<{ c: number; desc: boolean } | null>(null);
  const chaveOrd = (nome: string, ls: Linha[]): string | number | null => {
    if (!ord) return null;
    if (ord.c === 0) return nome;
    const x = vals(ls, K);
    return [x.md, x.h, x.fd, x.pd, x.m, x.f, x.fm, x.pr][ord.c - 1];
  };
  const ordenar = <T,>(itens: T[], nome: (t: T) => string, ls: (t: T) => Linha[]) => {
    if (!ord) return itens;
    const k = new Map(itens.map((t) => [t, chaveOrd(nome(t), ls(t))]));
    return [...itens].sort((a, b) => {
      const va = k.get(a),
        vb = k.get(b);
      if (va == null || vb == null) return va == null ? (vb == null ? 0 : 1) : -1;
      const r = typeof va === 'string' ? va.localeCompare(String(vb), 'pt-BR') : va - Number(vb);
      return ord.desc ? -r : r;
    });
  };
  const clicarOrd = (c: number) => setOrd((o) => (o?.c === c ? { c, desc: !o.desc } : { c, desc: c !== 0 }));
  const th = (c: number, rotulo: React.ReactNode, extra: { num?: boolean; ini?: boolean; title?: string } = {}) => (
    <th
      data-num={extra.num === false ? undefined : 'true'}
      data-ini={extra.ini ? 'true' : undefined}
      title={extra.title}
      className={s.ordenavel}
      aria-sort={ord?.c === c ? (ord.desc ? 'descending' : 'ascending') : 'none'}
      onClick={() => clicarOrd(c)}
    >
      {rotulo}
      <span className={s.seta}>{ord?.c === c ? (ord.desc ? '▼' : '▲') : ''}</span>
    </th>
  );
  const supX = supLista.find((x) => x.chave === supSel) ?? supLista[0];

  // Quadros: total da aba (empresa, gerência ou supervisão escolhida).
  const quadro = aba === 'sup' ? supX?.sup.membros ?? [] : aba.startsWith('g:') ? daGerencia(aba.slice(2)) : linhas;
  const nomeQuadro = aba === 'sup' ? (supX ? `supervisão ${supX.rot} (${nomeGerencia(supX.g)})` : '') : aba.startsWith('g:') ? `gerência ${nomeGerencia(aba.slice(2))}` : 'empresa toda';

  const ate = base.ontem;
  const inicioMes = `01/${base.mes.slice(5, 7)}`;
  const desatualizado = (() => {
    // Último dia de semana antes de hoje (como no artefato: só sábado e domingo ficam de fora).
    const t = new Date(`${base.hoje}T12:00:00`);
    do t.setDate(t.getDate() - 1);
    while (t.getDay() === 0 || t.getDay() === 6);
    const ult = t.toISOString().slice(0, 10);
    if (ult.slice(0, 7) !== base.mes) return false;
    return !ate || ate < ult;
  })();

  const cel = (v: number | null, forte?: boolean, ini?: boolean) => (
    <td data-num="true" data-ini={ini ? 'true' : undefined} style={{ fontWeight: forte ? 600 : undefined, color: v == null || v === 0 ? 'var(--texto-sec)' : v < 0 ? 'var(--vermelho)' : undefined }}>
      {v == null ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
    </td>
  );
  const linha = (chave: string, nome: string, ls: Linha[], tipo: '' | 'grupo' | 'recuo' | 'total') => {
    const x = vals(ls, K);
    return (
      <tr key={chave} className={tipo === 'total' ? s.total : undefined}>
        <td className={tipo === 'grupo' ? s.grupo : tipo === 'recuo' ? s.recuo : undefined}>{nome}</td>
        {cel(x.md, true, true)}
        {cel(x.h, true)}
        {cel(x.fd)}
        <td>{x.pd == null ? '—' : <Termometro p={x.pd} />}</td>
        {cel(x.m, false, true)}
        {cel(x.f)}
        {cel(x.fm)}
        <td>{x.pr == null ? '—' : <Termometro p={x.pr} />}</td>
      </tr>
    );
  };
  const cabecalho = (c1: string) => (
    <thead>
      <tr className={s.linhaGrupoParcial}>
        <th />
        <th colSpan={4} data-ini="true">
          Hoje
        </th>
        <th colSpan={4} data-ini="true">
          Mês
        </th>
      </tr>
      <tr>
        {th(0, `${c1} · ${NOME_RECORTE[K]} · R$`, { num: false })}
        {th(1, 'Meta dia', { ini: true, title: 'Meta do dia reajustada: falta para a meta do mês ÷ dias úteis restantes, contando hoje' })}
        {th(2, 'Venda hoje', { title: 'Pedidos a faturar + faturados (notas de hoje), como no Gerencial do SIG, menu 516' })}
        {th(3, 'Falta')}
        {th(4, '% Dia')}
        {th(5, 'Meta mês', { ini: true })}
        {th(6, 'Faturado', { title: ate ? `Notas de ${inicioMes} a ${dataBR(ate).slice(0, 5)}` : 'Sem notas antes de hoje' })}
        {th(7, 'Falta')}
        {th(8, '% Realizado')}
      </tr>
    </thead>
  );

  let corpo: React.ReactNode = null;
  if (aba === 'geral')
    corpo = (
      <>
        {cabecalho('Gerência')}
        <tbody>
          {ordenar(gerencias, (g) => nomeGerencia(g.nome), (g) => daGerencia(g.nome)).map((g) => linha(g.nome, nomeGerencia(g.nome), daGerencia(g.nome), ''))}
          {linha('tot', 'Total geral', linhas, 'total')}
        </tbody>
      </>
    );
  else if (aba === 'sup' && supX)
    corpo = (
      <>
        {cabecalho(`Vendedora · ${supX.rot} (${nomeGerencia(supX.g)})`)}
        <tbody>
          {ordenar(supX.sup.membros, (v) => v.n, (v) => [v]).map((v) => linha(v.n, v.n, [v], ''))}
          {linha('tot', `Total ${supX.rot}`, supX.sup.membros, 'total')}
        </tbody>
      </>
    );
  else if (aba.startsWith('g:')) {
    const g = gerencias.find((x) => x.nome === aba.slice(2));
    corpo = (
      <>
        {cabecalho('Supervisão / vendedora')}
        <tbody>
          {ordenar(g?.sups ?? [], (sp) => sp.nome, (sp) => sp.membros).flatMap((sp) => [
            linha(`s-${sp.nome}`, sp.nome, sp.membros, 'grupo'),
            ...ordenar(sp.membros, (v) => v.n, (v) => [v]).map((v) => linha(`v-${v.n}`, v.n, [v], 'recuo')),
          ])}
          {linha('tot', `Total ${nomeGerencia(aba.slice(2))}`, daGerencia(aba.slice(2)), 'total')}
        </tbody>
      </>
    );
  }

  const exportar = async () => {
    if (!ped) return;
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const CATS: Recorte[] = ['S', 'P', 'T'];
    const SUB = ['Meta dia', 'Venda hoje', 'Falta hoje', '% Dia', 'Meta mês', 'Faturado', 'Falta mês', '% Realizado'];
    const hora = hhmm(ped.lidoEm);
    const folha = (titulo: string, c1: string, L: { nome: string; ls: Linha[] }[]) => {
      const aoa: (string | number)[][] = [
        [titulo],
        [`Posição: ${dataBR(ped.dia)} às ${hora}  ·  Hoje = pedidos a faturar + faturados (Gerencial do SIG, menu 516)  ·  Faturado = notas até ${ate ? dataBR(ate) : '—'}  ·  Meta do dia (reajustada) = (meta − faturado) ÷ ${rest} dias úteis restantes  ·  Falta = meta − realizado`],
        [],
        [c1, ...CATS.flatMap((k) => [k === 'P' ? 'Papel (Chamex)' : NOME_RECORTE[k], ...Array(SUB.length - 1).fill('')])],
        ['', ...CATS.flatMap(() => SUB)],
      ];
      for (const l of L) {
        const r: (string | number)[] = [l.nome];
        for (const k of CATS) {
          const x = vals(l.ls, k);
          r.push(x.md ?? '—', x.h, x.fd ?? '—', x.pd ?? '—', x.m ?? '—', x.f, x.fm ?? '—', x.pr ?? '—');
        }
        aoa.push(r);
      }
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      // Formatos: dinheiro e porcentagem.
      for (let i = 0; i < L.length; i++)
        for (let c = 1; c <= CATS.length * SUB.length; c++) {
          const cell = ws[XLSX.utils.encode_cell({ r: 5 + i, c })];
          if (!cell || typeof cell.v !== 'number') continue;
          cell.z = [3, 7].includes((c - 1) % SUB.length) ? '0.0%' : '"R$" #,##0.00;[Red]-"R$" #,##0.00';
        }
      const N = 1 + CATS.length * SUB.length;
      ws['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: N - 1 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: N - 1 } },
        { s: { r: 3, c: 0 }, e: { r: 4, c: 0 } },
        ...CATS.map((_, i) => ({ s: { r: 3, c: 1 + i * SUB.length }, e: { r: 3, c: SUB.length * (i + 1) } })),
      ];
      ws['!cols'] = [{ wch: 34 }, ...CATS.flatMap(() => [{ wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 10 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 12 }])];
      return ws;
    };
    if (abas.includes('geral'))
      XLSX.utils.book_append_sheet(
        wb,
        folha('Parcial de Vendas · Geral', 'Gerência', [...gerencias.map((g) => ({ nome: nomeGerencia(g.nome), ls: daGerencia(g.nome) })), { nome: 'Total geral', ls: linhas }]),
        'Geral',
      );
    for (const a of abas.filter((x) => x.startsWith('g:'))) {
      const g = gerencias.find((x) => x.nome === a.slice(2));
      if (!g) continue;
      const L = g.sups.flatMap((sp) => [{ nome: sp.nome, ls: sp.membros }, ...sp.membros.map((v) => ({ nome: `    ${v.n}`, ls: [v] }))]);
      L.push({ nome: `Total ${nomeGerencia(g.nome)}`, ls: daGerencia(g.nome) });
      XLSX.utils.book_append_sheet(wb, folha(`Parcial de Vendas · Gerência ${nomeGerencia(g.nome)}`, 'Supervisão / vendedora', L), nomeGerencia(g.nome).slice(0, 31));
    }
    if (abas.includes('sup'))
      for (const x of supLista) {
        const L = [...x.sup.membros.map((v) => ({ nome: v.n, ls: [v] })), { nome: `Total ${x.rot}`, ls: x.sup.membros }];
        XLSX.utils.book_append_sheet(wb, folha(`Parcial de Vendas · Supervisão ${x.rot} (Gerência ${nomeGerencia(x.g)})`, 'Vendedora', L), `Sup ${x.rot}`.slice(0, 31));
      }
    const [hh, mm] = hora.split(':');
    XLSX.writeFile(wb, `Parcial_Vendas_${ped.dia}_${hh}h${mm}.xlsx`);
  };

  return (
    <>
      <div className={d.filtros}>
        <span className={d.painelSub} style={{ lineHeight: '34px' }}>
          {ped
            ? `Hoje ${dataBR(ped.dia)}, posição às ${hhmm(ped.lidoEm)} · ${ped.pedidos} pedidos a faturar e ${ped.notas} notas · faturado até ${ate ? dataBR(ate) : '—'} · ${rest} dias úteis restantes (contando hoje) de ${base.du.tot}`
            : `${nomeMes(base.mes)} · ${rest} dias úteis restantes (contando hoje) de ${base.du.tot}`}
        </span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button type="button" className={d.botao} onClick={() => carregar(true)} disabled={lendo}>
            {lendo ? 'Lendo o SIG2000…' : 'Atualizar'}
          </button>
          <button type="button" className={`${d.botao} ${d.botaoPrim}`} onClick={exportar} disabled={!ped || lendo}>
            Exportar Excel
          </button>
        </span>
      </div>
      {abas.length > 1 && (
        <div className={d.abas} role="tablist">
          {abas.map((a) => (
            <button key={a} role="tab" className={d.aba} aria-selected={aba === a} onClick={() => setAba(a)}>
              {a === 'geral' ? 'Geral' : a === 'sup' ? 'Supervisoras' : nomeGerencia(a.slice(2))}
            </button>
          ))}
        </div>
      )}
      <main className={d.conteudo}>
        {aba === 'sup' && supLista.length > 1 && (
          <div className={`${d.segmentado} ${s.botoesSup}`} role="group" aria-label="Supervisora">
            {supLista.map((x) => (
              <button key={x.chave} type="button" aria-pressed={x.chave === supX?.chave} onClick={() => setSup(x.chave)}>
                {x.rot}
                <span className={s.tagGer} title={`Gerência ${nomeGerencia(x.g)}`}>
                  {nomeGerencia(x.g)}
                </span>
              </button>
            ))}
          </div>
        )}
        {lendo && !ped && (
          <div className={s.progresso}>
            Lendo no SIG2000 os pedidos a faturar e as notas de hoje, e os itens de cada pedido para separar Papel e Padrão. A primeira leitura do dia pode levar alguns minutos; as seguintes só leem os pedidos novos.
            <i />
          </div>
        )}
        {erro && (
          <div className={s.erro}>
            Não foi possível ler os pedidos no SIG2000: {erro}{' '}
            <button type="button" className={d.botao} onClick={() => carregar(true)}>
              Tentar de novo
            </button>
          </div>
        )}
        {desatualizado && (
          <div className={s.aviso}>
            <b>Faturado do mês desatualizado.</b> O faturado e a meta do dia usam notas até {ate ? dataBR(ate) : 'o início do mês'}. O robô do SIG2000 grava o faturado às 06:30, 09:30,
            12:30, 15:30 e 19:00; se o atraso continuar, avise o administrador.
          </div>
        )}
        {!!ped?.semItens && (
          <div className={s.nota}>
            {ped.semItens} pedido{ped.semItens > 1 ? 's' : ''} sem itens no SIG: o valor inteiro foi contado em Padrão.
          </div>
        )}

        <Secao>
          Hoje · pedidos a faturar + faturados{ped ? ` às ${hhmm(ped.lidoEm)}` : ''} · {nomeQuadro}
        </Secao>
        <Kpis colunas={3}>
          {(['T', 'P', 'S'] as Recorte[]).map((k) => {
            const x = vals(quadro, k);
            return (
              <Kpi key={k} rotulo={`${k === 'P' ? 'Papel (Chamex)' : NOME_RECORTE[k]} · hoje`} valor={ped ? fmtR2(x.h) : '—'} cor={k === 'T' ? undefined : COR_VENDAS[k]}>
                {ped && (
                  <div className={s.kpiSub}>
                    A faturar <b>{fmtR2(x.a)}</b> · Faturados <b>{fmtR2(x.h - x.a)}</b>
                  </div>
                )}
                <div className={s.kpiSub}>
                  {x.md == null ? 'sem meta do dia' : x.fd ? <>Faltam <b>{fmtR2(x.fd)}</b> para a meta do dia ({fmtR2(x.md)})</> : <>Meta do dia ({fmtR2(x.md)}) batida</>}
                </div>
                {x.md != null && ped && <Termometro p={x.pd} />}
                <div className={s.kpiSub} style={{ marginTop: 8 }}>
                  {x.m == null ? 'sem meta do mês' : x.fm ? <>Faltam <b>{fmtR2(x.fm)}</b> para a meta do mês ({fmtR2(x.m)})</> : <>Meta do mês ({fmtR2(x.m)}) batida</>}
                </div>
                {x.m != null && <Termometro p={x.pr} />}
              </Kpi>
            );
          })}
        </Kpis>

        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
          <SeletorRecorte valor={K} onChange={setK} />
        </div>
        <div className={d.tabelaCaixa} style={{ maxHeight: 'none' }}>
          <table className={`${d.tabela} ${s.tabelaParcial}`}>{corpo}</table>
        </div>

        <div className={s.nota}>
          <b>Venda hoje</b> = pedidos a faturar + faturados, como no Gerencial do SIG2000 (menu 516), lidos ao abrir a página ou ao clicar em Atualizar.{' '}
          <b>Faturados</b> = notas emitidas hoje (gerencial de vendas, a mesma fonte do Painel). <b>Pedidos a faturar</b> = pedidos de venda de hoje ainda sem nota
          (digitado, bloqueado, bloqueado no financeiro, expedição, montagem de carga); ficam fora os pedidos no crédito, os reprovados, as bonificações, as
          transferências, os pedidos para a própria JAE e os pedidos feitos em dias anteriores que o SIG regravou com a data de hoje
          {ped?.antigos ? ` (${ped.antigos} agora)` : ''}. Valor do pedido = total dos itens; Papel e Padrão vêm dos itens.
          <br />
          <b>Faturado.</b> Notas faturadas de {nomeMes(base.mes)} antes de hoje{ate ? ` (até ${dataBR(ate)})` : ''}, as mesmas do Painel de Vendas. As notas de hoje não
          entram aqui: elas estão na Venda hoje.
          <br />
          <b>Metas.</b> As mesmas do Painel de Vendas (Vendas → Parâmetros): meta da gerência quando a linha é a gerência inteira, da supervisão quando é a supervisão
          inteira, senão a soma das metas das vendedoras; sem meta aparece “—”. Meta Total = Padrão + Papel.
          <br />
          <b>% Realizado</b> = faturado ÷ meta do mês. <b>Meta do dia (reajustada)</b> = (meta do mês − faturado) ÷ {rest} dias úteis restantes ({base.du.tot} dias úteis no mês, menos{' '}
          {base.du.antesDeHoje} antes de hoje; hoje conta como restante). Se o faturado já passou da meta, a meta do dia é zero. <b>% Dia</b> = venda hoje ÷ meta do dia. <b>Falta</b> (hoje) = meta do dia − venda hoje; <b>Falta</b> (mês) = meta do mês − faturado; zero quando já bateu.
          <br />
          <b>Papel</b> = códigos Chamex; <b>Padrão</b> = os demais itens. Vendedoras fora da tabela de equipes aparecem em “Não cadastradas”. O Excel traz Padrão, Papel e
          Total lado a lado em cada aba.
        </div>
      </main>
    </>
  );
}
