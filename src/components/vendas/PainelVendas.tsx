'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import d from '@/components/monitoramento/dashboard/dashboard.module.css';
import { TabelaCompras, type Coluna } from '@/components/compras/TabelaCompras';
import { agregar, agregarOntem, carteira, carteiraAtendida, metaDe, total, type Trio, type TrioOntem } from '@/lib/vendas/agregacao';
import type { BaseVendas, VendedoraBase } from '@/lib/vendas/dados';
import {
  dataBR,
  fmtN,
  fmtP,
  fmtR,
  GERENCIAS_COM_ABA,
  GERENCIAS_COM_TICKET,
  MESES_RECUPERADO,
  NAO_CADASTRADA,
  NOME_RECORTE,
  NOME_RECORTE_LONGO,
  nomeGerencia,
  nomeMes,
  OBS_GERENCIA,
  ORDEM_GERENCIAS,
  diasRestantes,
  falta,
  metaDia,
  projecao,
  rotuloSupervisao,
  somarMeses,
  SUPERVISOES_COM_ABA,
  type Recorte,
  type ResultadoMeta,
} from '@/lib/vendas/regras';
import { COR } from '@/lib/ui/cores';
import { Barras, COR_VENDAS, Kpi, Kpis, Painel, Secao, SeletorRecorte, Termometro } from './ui';
import s from './vendas.module.css';

/**
 * Painel de Vendas (11/12/2026): recriação do artefato "Vendas · Jae Descartáveis" com os dados do banco.
 * Abas: Geral, Clientes, uma por gerência (Andressa, Nobre, Lisandra) e Supervisoras. Gerente vê só a aba da própria
 * gerência; supervisora, só a própria supervisão (a base já chega recortada pelo servidor).
 */

interface Filtro {
  G: string | null;
  S: string | null;
  V: string | null;
}
type Aba = 'geral' | 'clientes' | 'sup' | `g:${string}`;

const ordemGer = (a: string, b: string) => {
  const ia = ORDEM_GERENCIAS.indexOf(a),
    ib = ORDEM_GERENCIAS.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'pt-BR');
};
const uniq = (l: string[]) => [...new Set(l)].sort((a, b) => a.localeCompare(b, 'pt-BR'));
const mkMeta = (b: BaseVendas, K: Recorte) => (K === 'T' ? null : b.metas.markup[K]);

export function PainelVendas({ base, meses }: { base: BaseVendas; meses: string[] }) {
  const router = useRouter();
  const v = base.vend;
  const temVenda = useMemo(() => new Set(base.f.map((r) => r[0])), [base]);

  // Abas da visão.
  const gerencias = uniq(v.map((x) => x.g));
  const supAbas = useMemo(() => {
    if (base.visao.tipo === 'supervisao') {
      const sup = base.visao.nome;
      const g = v.find((x) => x.s === sup)?.g ?? '';
      return [[g, sup, rotuloSupervisao(sup)] as [string, string, string]];
    }
    return SUPERVISOES_COM_ABA.filter(([g, sup]) => v.some((x) => x.g === g && x.s === sup));
  }, [base, v]);
  const abas: Aba[] =
    base.visao.tipo === 'supervisao'
      ? ['sup']
      : base.visao.tipo === 'gerencia'
        ? [`g:${base.visao.nome}`]
        : ['geral', 'clientes', ...GERENCIAS_COM_ABA.filter((g) => gerencias.includes(g)).map((g) => `g:${g}` as Aba), ...(supAbas.length ? (['sup'] as Aba[]) : [])];
  const [aba, setAba] = useState<Aba>(abas[0]);
  const [supI, setSupI] = useState(0);
  const [filtros, setFiltros] = useState<Record<string, Filtro>>({});

  const travaG = aba.startsWith('g:') ? aba.slice(2) : aba === 'sup' ? (supAbas[supI]?.[0] ?? null) : null;
  const travaS = aba === 'sup' ? (supAbas[supI]?.[1] ?? null) : null;
  const chaveF = aba === 'sup' ? `sup${supI}` : aba;
  const F0 = filtros[chaveF] ?? { G: null, S: null, V: null };
  const F: Filtro = { G: travaG ?? F0.G, S: travaS ?? F0.S, V: F0.V };
  const usaFiltro = aba !== 'geral';
  const ok = (i: number) => {
    if (!usaFiltro) return true;
    const x = v[i];
    return (!F.G || x.g === F.G) && (!F.S || x.s === F.S) && (!F.V || x.n === F.V);
  };
  const idxF = v.map((_, i) => i).filter(ok);

  const setF = (k: keyof Filtro, val: string | null) => {
    const n: Filtro = { ...F };
    if (k === 'G') Object.assign(n, { G: val, S: null, V: null });
    if (k === 'S') {
      Object.assign(n, { S: val, V: null });
      const gs = uniq(v.filter((x) => x.s === val).map((x) => x.g));
      if (val && gs.length === 1) n.G = gs[0];
    }
    if (k === 'V') {
      n.V = val;
      const x = v.find((z) => z.n === val);
      if (x) Object.assign(n, { G: x.g, S: x.s });
    }
    if (travaG) n.G = travaG;
    if (travaS) n.S = travaS;
    setFiltros({ ...filtros, [chaveF]: n });
  };
  const alterna = (k: keyof Filtro) => (val: string) => setF(k, F[k] === val ? null : val);

  // Opções dos filtros: só vendedoras com venda no mês.
  const comVenda = v.filter((_, i) => temVenda.has(i));
  const opG = uniq(comVenda.map((x) => x.g));
  const opS = uniq(comVenda.filter((x) => !F.G || x.g === F.G).map((x) => x.s));
  const opV = uniq(comVenda.filter((x) => (!F.G || x.g === F.G) && (!F.S || x.s === F.S)).map((x) => x.n));

  const periodo = `${nomeMes(base.mes)}${base.ate ? ` (até ${dataBR(base.ate)})` : ''}`;
  const contexto: [string, string][] = [
    ['Período', periodo],
    ['Gerência', F.G ?? 'Todas'],
    ['Supervisão', F.S ?? 'Todas'],
    ['Vendedora', F.V ?? 'Todas'],
    ['Fonte', 'SIG2000, gerencial de vendas (faturado); equipes e metas: Vendas → Parâmetros'],
    ['Exportado em', new Date().toLocaleString('pt-BR')],
  ];
  const nomeAba = (a: Aba) => (a === 'geral' ? 'Geral' : a === 'clientes' ? 'Clientes' : a === 'sup' ? (base.visao.tipo === 'supervisao' ? `Supervisão ${supAbas[0]?.[2] ?? ''}` : 'Supervisoras') : nomeGerencia(a.slice(2)));

  return (
    <>
      <div className={d.filtros}>
        <label className={d.campo}>
          <span className="rotulo">Mês</span>
          <select value={base.mes} onChange={(e) => router.push(`/vendas?mes=${e.target.value}`)}>
            {(meses.includes(base.mes) ? meses : [base.mes, ...meses]).map((m) => (
              <option key={m} value={m}>
                {nomeMes(m)}
              </option>
            ))}
          </select>
        </label>
        {usaFiltro && aba === 'clientes' && (
          <Selecao rotulo="Gerência" valor={F.G} opcoes={opG} onChange={(x) => setF('G', x)} />
        )}
        {usaFiltro && aba !== 'sup' && <Selecao rotulo="Supervisão" valor={F.S} opcoes={opS} onChange={(x) => setF('S', x)} />}
        {usaFiltro && <Selecao rotulo="Vendedora" valor={F.V} opcoes={opV} onChange={(x) => setF('V', x)} />}
        {usaFiltro && (
          <button type="button" className={d.botao} onClick={() => setFiltros({ ...filtros, [chaveF]: { G: null, S: null, V: null } })}>
            Limpar filtros
          </button>
        )}
        <span className={d.painelSub} style={{ marginLeft: 'auto', lineHeight: '34px', whiteSpace: 'nowrap' }}>
          {periodo} · {base.du.pas} de {base.du.tot} dias úteis · fonte: SIG2000
        </span>
      </div>
      {abas.length > 1 && (
        <div className={d.abas} role="tablist">
          {abas.map((a) => (
            <button key={a} role="tab" className={d.aba} aria-selected={aba === a} onClick={() => setAba(a)}>
              {nomeAba(a)}
            </button>
          ))}
        </div>
      )}
      <main className={d.conteudo}>
        {!base.f.length && <div className={s.aviso}>Ainda não há faturado de {nomeMes(base.mes)} no banco. O robô do SIG2000 grava às 06:30, 09:30, 12:30, 15:30 e 19:00 (seg a sáb).</div>}
        {aba === 'sup' && supAbas.length > 1 && (
          <div className={`${d.segmentado} ${s.botoesSup}`} role="group">
            {supAbas.map((x, i) => (
              <button key={x[1]} type="button" aria-pressed={i === supI} onClick={() => setSupI(i)}>
                {x[2]}
                <span className={s.tagGer} title={`Gerência ${nomeGerencia(x[0])}`}>
                  {nomeGerencia(x[0])}
                </span>
              </button>
            ))}
          </div>
        )}
        {aba === 'geral' && <AbaGeral base={base} contexto={contexto} />}
        {aba === 'clientes' && <AbaClientes base={base} ok={ok} idx={idxF} F={F} alterna={alterna} contexto={contexto} />}
        {(aba.startsWith('g:') || aba === 'sup') && (
          <AbaGerencia
            key={chaveF}
            base={base}
            ok={ok}
            idx={idxF}
            F={F}
            alterna={alterna}
            contexto={contexto}
            titulo={F.V ? `Vendedora ${F.V} · supervisão ${F.S}` : F.S ? `Supervisão ${rotuloSupervisao(F.S)} · gerência ${nomeGerencia(F.G ?? '')}` : `Total da gerência ${nomeGerencia(F.G ?? '')}`}
            sup={aba === 'sup'}
          />
        )}
        <Notas base={base} />
      </main>
    </>
  );
}

function Selecao({ rotulo, valor, opcoes, onChange }: { rotulo: string; valor: string | null; opcoes: string[]; onChange: (v: string | null) => void }) {
  return (
    <label className={d.campo}>
      <span className="rotulo">{rotulo}</span>
      <select value={valor ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Todas</option>
        {(valor && !opcoes.includes(valor) ? [valor, ...opcoes] : opcoes).map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );
}

// ---------------------------------------------------------------- blocos de venda
function KpisVenda({ base, t, meta }: { base: BaseVendas; t: Trio; meta: ResultadoMeta | null }) {
  const o = t.T;
  const at = meta?.m ? o.v / meta.m : null;
  const proj = projecao(o.v, base.du);
  const pat = meta?.m && proj != null ? proj / meta.m : null;
  const mkCat = (K: 'S' | 'P') => {
    const alvo = base.metas.markup[K];
    return (
      <>
        <div className={s.termoRotulo}>
          {NOME_RECORTE[K]} · meta {fmtP(alvo).replace(',0', '')}
        </div>
        <Termometro p={t[K].mk != null && alvo ? t[K].mk! / alvo : null} rotulo={fmtP(t[K].mk)} />
      </>
    );
  };
  const piores = (['S', 'P'] as const).map((K) => (t[K].mk != null && base.metas.markup[K] ? t[K].mk! / base.metas.markup[K] : null)).filter((x): x is number => x != null);
  const m = meta?.m ?? null;
  const fal = m == null ? null : falta(m, o.v);
  const md = metaDia(m, o.v, base.du);
  const rest = diasRestantes(base.du);
  const bater = m == null ? '' : ` para bater ${fmtR(m)}`;
  // 5 colunas, 2 linhas: em cima meta, realizado, atingimento, falta para a meta e meta do dia; embaixo projeção, clientes e rentabilidade.
  return (
    <Kpis colunas={5}>
      <Kpi rotulo="Meta" valor={meta ? fmtR(meta.m) : '—'} sub={meta?.m ? `Papel ${fmtP(meta.mP / meta.m)} · Padrão ${fmtP(meta.mS / meta.m)}` : 'sem meta'} />
      <Kpi rotulo="Realizado" valor={fmtR(o.v)} sub={fal ? `faltam ${fmtR(fal)}${bater}` : o.v ? `Papel ${fmtP(t.P.v / o.v)} · Padrão ${fmtP(t.S.v / o.v)}` : '—'} />
      <Kpi rotulo="% de atingimento da meta" valor={fmtP(at)} cor={at == null ? 'var(--borda)' : undefined}>
        <Termometro p={at} grande escala />
      </Kpi>
      <Kpi rotulo="Falta para a meta" valor={fal == null ? '—' : fmtR(fal)} sub={m == null ? 'sem meta' : fal ? `para bater ${fmtR(m)}` : `meta de ${fmtR(m)} batida`} />
      <Kpi
        rotulo="Meta do dia (reajustada)"
        valor={md == null ? '—' : fmtR(md)}
        sub={m == null ? 'sem meta' : !rest ? 'mês encerrado' : `faltam ${fmtR(fal!)} ÷ ${rest} dias úteis (com hoje)`}
      />
      <Kpi
        rotulo="Venda projetada"
        valor={proj == null ? '—' : fmtR(proj)}
        sub={proj == null || m == null ? `realizado ÷ ${base.du.pas} dias úteis × ${base.du.tot}` : proj < m ? `faltariam ${fmtR(m - proj)}${bater}` : `passa ${fmtR(proj - m)} da meta`}
      />
      <Kpi rotulo="Projeção do atingimento" valor={fmtP(pat)} cor={pat == null ? 'var(--borda)' : undefined}>
        <Termometro p={pat} grande escala />
      </Kpi>
      <Kpi
        rotulo="Clientes atendidos"
        valor={fmtN(o.a.size)}
        sub={
          <>
            Novos <b>{fmtN(o.nw.size)}</b> · Recuperados <b>{fmtN(o.rc.size)}</b>
          </>
        }
      />
      <Kpi rotulo="Margem %" valor={fmtP(o.mg)} sub="1 − custo ÷ venda" />
      <Kpi rotulo="Markup total" valor={fmtP(o.mk)} cor={piores.length ? undefined : 'var(--borda)'}>
        {mkCat('S')}
        {mkCat('P')}
      </Kpi>
    </Kpis>
  );
}

interface LinhaNivel {
  k: string;
  extra: string[];
  t: Trio;
  meta: (K: Recorte) => ResultadoMeta | null;
  tipo: 'linha' | 'total' | 'ext';
}

function colunasVenda(base: BaseVendas, primeiras: string[], K: Recorte, ticket: boolean): Coluna<LinhaNivel>[] {
  const o = (l: LinhaNivel) => l.t[K];
  const at = (l: LinhaNivel) => {
    const m = l.meta(K);
    return m?.m ? o(l).v / m.m : null;
  };
  const pat = (l: LinhaNivel) => {
    const m = l.meta(K);
    const p = projecao(o(l).v, base.du);
    return m?.m && p != null ? p / m.m : null;
  };
  const mk = (rot: string, KK: Recorte): Coluna<LinhaNivel> => ({
    rotulo: rot,
    valor: (l) => (l.t[KK].mk == null ? null : Math.round(l.t[KK].mk! * 1000) / 10),
    mostrar: (l) => {
      const alvo = mkMeta(base, KK);
      return alvo ? <Termometro p={l.t[KK].mk != null ? l.t[KK].mk! / alvo : null} rotulo={fmtP(l.t[KK].mk)} /> : fmtP(l.t[KK].mk);
    },
  });
  const pct = (rot: string, f: (l: LinhaNivel) => number | null): Coluna<LinhaNivel> => ({
    rotulo: rot,
    valor: (l) => (f(l) == null ? null : Math.round(f(l)! * 1000) / 10),
    mostrar: (l) => (f(l) == null ? '—' : <Termometro p={f(l)} />),
  });
  const mkRot = (KK: 'S' | 'P') => `${NOME_RECORTE[KK]} ${fmtP(base.metas.markup[KK]).replace(',0', '')}`;
  const mes = 'Mês · R$';
  const prj = 'Projeção · R$';
  return [
    ...primeiras.map((r, i): Coluna<LinhaNivel> => ({ rotulo: r, valor: (l) => l.extra[i] ?? '' })),
    {
      rotulo: 'Meta do dia',
      grupo: 'Reajustada · R$',
      valor: (l) => {
        const x = metaDia(l.meta(K)?.m, o(l).v, base.du);
        return x == null ? null : Math.round(x);
      },
    },
    { rotulo: 'Meta', grupo: mes, valor: (l) => l.meta(K)?.m ?? null, mostrar: (l) => (l.meta(K) ? fmtN(l.meta(K)!.m) : '—') },
    { rotulo: 'Realizado', grupo: mes, valor: (l) => Math.round(o(l).v) },
    { rotulo: 'Falta', grupo: mes, valor: (l) => (l.meta(K) ? Math.round(falta(l.meta(K)!.m, o(l).v)) : null) },
    { ...pct('% ating.', at), grupo: mes },
    { rotulo: 'Venda', grupo: prj, valor: (l) => (projecao(o(l).v, base.du) == null ? null : Math.round(projecao(o(l).v, base.du)!)) },
    { ...pct('% ating.', pat), grupo: prj },
    ...(K === 'T' ? [{ rotulo: '% Papel', valor: (l: LinhaNivel) => (l.t.T.v ? Math.round((l.t.P.v / l.t.T.v) * 1000) / 10 : null), mostrar: (l: LinhaNivel) => fmtP(l.t.T.v ? l.t.P.v / l.t.T.v : null) }] : []),
    { rotulo: 'Atendidos', grupo: 'Clientes', valor: (l) => o(l).a.size },
    { rotulo: 'Novos', grupo: 'Clientes', valor: (l) => o(l).nw.size },
    { rotulo: 'Recup.', grupo: 'Clientes', valor: (l) => o(l).rc.size },
    ...(K === 'T' ? [{ ...mk('Total', 'T'), grupo: 'Markup' }, { ...mk(mkRot('S'), 'S'), grupo: 'Markup' }, { ...mk(mkRot('P'), 'P'), grupo: 'Markup' }] : [mk(`Markup (meta ${fmtP(base.metas.markup[K]).replace(',0', '')})`, K)]),
    ...(ticket && K === 'T' ? [{ rotulo: 'Ticket médio', valor: (l: LinhaNivel) => (l.t.T.notas ? Math.round(l.t.T.v / l.t.T.notas) : null) }] : []),
    { rotulo: 'Margem %', valor: (l) => (o(l).mg == null ? null : Math.round(o(l).mg! * 1000) / 10), mostrar: (l) => fmtP(o(l).mg) },
  ];
}

/** Linhas de um nível (gerência, supervisão ou vendedora) + Total + linhas de acompanhamento fora do total. */
function linhasNivel(base: BaseVendas, ok: (i: number) => boolean, chave: (v: VendedoraBase) => string, extra: (k: string) => string[], nf: number, filtrado: boolean, acompanha?: string | null): LinhaNivel[] {
  const R = agregar(base, chave, ok);
  const idxDe = (k: string) => base.vend.map((_, i) => i).filter((i) => ok(i) && chave(base.vend[i]) === k);
  const ks = [...R.keys()].sort((a, b) => R.get(b)!.T.v - R.get(a)!.T.v);
  const todos = base.vend.map((_, i) => i).filter(ok);
  const linhas: LinhaNivel[] = ks.map((k) => ({ k, extra: extra(k), t: R.get(k)!, meta: (K) => metaDe(base, idxDe(k), K), tipo: 'linha' }));
  const tot = Array(nf).fill('') as string[];
  tot[0] = filtrado ? 'Total do filtro' : 'Total';
  linhas.push({ k: '', extra: tot, t: total(base, ok), meta: (K) => metaDe(base, todos, K), tipo: 'total' });
  if (acompanha && !filtrado) {
    // Ex.: ANAMARIA2 na aba da Lisandra: aparece só para acompanhamento, fora do total da gerência.
    const ext = base.vend.map((_, i) => i).filter((i) => base.vend[i].acompanha === acompanha);
    for (const i of ext) {
      const t = agregar(base, () => 'x', (j) => j === i).get('x');
      if (!t) continue;
      const e = extra(base.vend[i].n);
      e[0] = base.vend[i].n;
      linhas.push({ k: base.vend[i].n, extra: e, t, meta: (K) => metaDe(base, [i], K), tipo: 'ext' });
    }
  }
  return linhas;
}

function TabelaNivel(props: {
  base: BaseVendas;
  titulo: string;
  primeiras: string[];
  linhas: LinhaNivel[];
  K: Recorte;
  ticket?: boolean;
  onClique?: (k: string) => void;
  selecionado?: string | null;
  contexto: [string, string][];
}) {
  const { base, titulo, primeiras, linhas, K, ticket, onClique, selecionado, contexto } = props;
  const colunas = useMemo(() => colunasVenda(base, primeiras, K, !!ticket), [base, primeiras, K, ticket]);
  return (
    <TabelaCompras classe={s.tabelaVendas}
      titulo={`${titulo} ${NOME_RECORTE[K]}`}
      colunas={colunas}
      linhas={linhas}
      chave={(l, i) => `${l.tipo}${l.k}${i}`}
      fixa={(l) => l.tipo !== 'linha'}
      onLinha={onClique ? (l) => l.tipo === 'linha' && onClique(l.k) : undefined}
      selecionada={(l) => !!selecionado && l.k === selecionado}
      contexto={contexto}
      limite={400}
    />
  );
}

function ResumoVenda({ base, t, idx, ticket, contexto }: { base: BaseVendas; t: Trio; idx: number[]; ticket: boolean; contexto: [string, string][] }) {
  const linhas: (LinhaNivel & { K: Recorte })[] = (['T', 'P', 'S'] as Recorte[]).map((K) => ({ k: K, K, extra: [NOME_RECORTE_LONGO[K]], t: { T: t[K], P: t[K], S: t[K] }, meta: () => metaDe(base, idx, K), tipo: K === 'T' ? 'total' : 'linha' }));
  // Uma coluna de markup por linha: a da própria categoria (Total sem meta).
  const colunas = useMemo(() => {
    const c = colunasVenda(base, ['Recorte'], 'S', false).filter((x) => !x.rotulo.startsWith('Markup'));
    const mk: Coluna<LinhaNivel & { K: Recorte }> = {
      rotulo: 'Markup',
      valor: (l) => (l.t.T.mk == null ? null : Math.round(l.t.T.mk * 1000) / 10),
      mostrar: (l) => {
        const alvo = mkMeta(base, l.K);
        return alvo ? <Termometro p={l.t.T.mk != null ? l.t.T.mk / alvo : null} rotulo={fmtP(l.t.T.mk)} /> : fmtP(l.t.T.mk);
      },
    };
    const tk: Coluna<LinhaNivel & { K: Recorte }>[] = ticket
      ? [{ rotulo: 'Ticket médio', valor: (l) => (l.K === 'T' && l.t.T.notas ? Math.round(l.t.T.v / l.t.T.notas) : null) }]
      : [];
    const i = c.findIndex((x) => x.rotulo === 'Margem %');
    return [...c.slice(0, i), mk, ...tk, ...c.slice(i)] as Coluna<LinhaNivel & { K: Recorte }>[];
  }, [base, ticket]);
  return (
    <Painel titulo="Resumo Total · Papel (Chamex) · Padrão (sem Chamex)">
      <TabelaCompras classe={s.tabelaVendas} titulo="Resumo Total Papel Padrao" colunas={colunas} linhas={linhas} chave={(l) => l.K} contexto={contexto} limite={0} />
    </Painel>
  );
}

function GraficosVenda({ base, ok, niveis, atual, onClique }: { base: BaseVendas; ok: (i: number) => boolean; niveis: ('g' | 's' | 'n')[]; atual: Filtro; onClique: (nivel: 'G' | 'S' | 'V') => (k: string) => void }) {
  const ch = { g: (x: VendedoraBase) => x.g, s: (x: VendedoraBase) => x.s, n: (x: VendedoraBase) => x.n };
  const nome = { g: 'gerência', s: 'supervisão', n: 'vendedora' };
  const filtroDe = { g: 'G', s: 'S', n: 'V' } as const;
  return (
    <>
      {niveis.map((nv) => {
        const R = agregar(base, ch[nv], ok);
        const ks = [...R.keys()].sort((a, b) => R.get(b)!.T.v - R.get(a)!.T.v);
        const km = [...R.keys()].filter((k) => R.get(k)!.T.mk != null).sort((a, b) => (R.get(b)!.S.mk ?? -1) - (R.get(a)!.S.mk ?? -1));
        const cur = atual[filtroDe[nv]];
        return (
          <div className={s.grade2} key={nv}>
            <Painel titulo={`Realizado por ${nome[nv]}`} sub="R$ · Papel e Padrão · clique numa barra para filtrar">
              <Barras
                rotulos={ks}
                empilhado
                atual={cur}
                onClique={onClique(filtroDe[nv])}
                series={[
                  { rotulo: 'Papel', valores: ks.map((k) => R.get(k)!.P.v), cor: COR_VENDAS.P },
                  { rotulo: 'Padrão', valores: ks.map((k) => R.get(k)!.S.v), cor: COR_VENDAS.S },
                ]}
              />
            </Painel>
            <Painel titulo={`Markup por ${nome[nv]}`} sub={`metas: Padrão ${fmtP(base.metas.markup.S)} · Papel ${fmtP(base.metas.markup.P)}`}>
              <Barras
                rotulos={km}
                formato="pct"
                atual={cur}
                onClique={onClique(filtroDe[nv])}
                series={[
                  { rotulo: 'Padrão', valores: km.map((k) => (R.get(k)!.S.mk == null ? null : R.get(k)!.S.mk! * 100)), cor: COR_VENDAS.S },
                  { rotulo: 'Papel', valores: km.map((k) => (R.get(k)!.P.mk == null ? null : R.get(k)!.P.mk! * 100)), cor: COR_VENDAS.P },
                ]}
                pontos={{ rotulo: 'Total', valores: km.map((k) => R.get(k)!.T.mk! * 100), cor: COR.texto }}
                marcas={[
                  { valor: base.metas.markup.S * 100, cor: COR_VENDAS.S, texto: 'meta Padrão' },
                  { valor: base.metas.markup.P * 100, cor: '#6E8A1E', texto: 'meta Papel' },
                ]}
              />
            </Painel>
          </div>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------- aba Geral
function AbaGeral({ base, contexto }: { base: BaseVendas; contexto: [string, string][] }) {
  const ok = () => true;
  const todos = base.vend.map((_, i) => i);
  const t = total(base, ok);
  const [K, setK] = useState<Recorte>('T');
  const linhas = linhasNivel(base, ok, (x) => x.g, (k) => [nomeGerencia(k)], 1, false);
  linhas.sort((a, b) => (a.tipo === 'total' ? 1 : b.tipo === 'total' ? -1 : ordemGer(a.k, b.k)));
  return (
    <>
      <KpisVenda base={base} t={t} meta={metaDe(base, todos, 'T')} />
      <ResumoVenda base={base} t={t} idx={todos} ticket={false} contexto={contexto} />
      <Painel titulo={`Por gerência · ${NOME_RECORTE[K]}`} acoes={<SeletorRecorte valor={K} onChange={setK} />}>
        <TabelaNivel base={base} titulo="Por gerencia" primeiras={['Gerência']} linhas={linhas} K={K} contexto={contexto} />
      </Painel>
      <GraficosVenda base={base} ok={ok} niveis={['g', 's']} atual={{ G: null, S: null, V: null }} onClique={() => () => {}} />
    </>
  );
}

// ---------------------------------------------------------------- abas das gerências e Supervisoras
function AbaGerencia({
  base,
  ok,
  idx,
  F,
  alterna,
  contexto,
  titulo,
  sup,
}: {
  base: BaseVendas;
  ok: (i: number) => boolean;
  idx: number[];
  F: Filtro;
  alterna: (k: keyof Filtro) => (v: string) => void;
  contexto: [string, string][];
  titulo: string;
  sup: boolean;
}) {
  const [K, setK] = useState<Recorte>('T');
  const [KL, setKL] = useState<Recorte>('T');
  const t = total(base, ok);
  const G = F.G ?? '';
  const ticket = GERENCIAS_COM_TICKET.includes(G);
  const filtrado = !!(F.V || (!sup && F.S));
  const porSup = linhasNivel(base, ok, (x) => x.s, (k) => [k], 1, filtrado, sup ? null : G);
  const porVen = linhasNivel(base, ok, (x) => x.n, (k) => [k, base.vend.find((z) => z.n === k)?.s ?? ''], 2, filtrado, sup ? null : G);
  return (
    <>
      <Secao>{titulo}</Secao>
      <KpisVenda base={base} t={t} meta={metaDe(base, idx, 'T')} />
      <ResumoVenda base={base} t={t} idx={idx} ticket={ticket} contexto={contexto} />
      <Secao>Gráficos · clique numa barra para filtrar</Secao>
      <GraficosVenda base={base} ok={ok} niveis={['s', 'n']} atual={F} onClique={(n) => (k) => alterna(n)(k)} />
      <Secao acoes={<SeletorRecorte valor={K} onChange={setK} />}>Detalhe por nível</Secao>
      <Painel titulo={`Por supervisão · ${NOME_RECORTE[K]}`} sub="clique para filtrar">
        <TabelaNivel base={base} titulo={`Por supervisao ${G}`} primeiras={['Supervisão']} linhas={porSup} K={K} ticket={ticket} onClique={alterna('S')} selecionado={F.S} contexto={contexto} />
      </Painel>
      <Painel titulo={`Por vendedora · ${NOME_RECORTE[K]}`} sub="clique para filtrar">
        <TabelaNivel base={base} titulo={`Por vendedora ${G}`} primeiras={['Vendedora', 'Supervisão']} linhas={porVen} K={K} ticket={ticket} onClique={alterna('V')} selecionado={F.V} contexto={contexto} />
      </Painel>
      {!sup && OBS_GERENCIA[G] && <div className={s.nota}>Observação: {OBS_GERENCIA[G]}</div>}
      <Secao>Clientes atendidos</Secao>
      <KpisClientes t={t} />
      <GraficosClientes base={base} ok={ok} niveis={['s', 'n']} atual={F} alterna={alterna} lado />
      <TabelaClientes base={base} ok={ok} titulo={`Clientes por supervisao ${G}`} primeiras={['Supervisão']} chave={(x) => x.s} extra={(k) => [k]} onClique={alterna('S')} selecionado={F.S} filtrado={filtrado} contexto={contexto} />
      <TabelaClientes
        base={base}
        ok={ok}
        titulo={`Clientes por vendedora ${G}`}
        primeiras={['Vendedora', 'Supervisão']}
        chave={(x) => x.n}
        extra={(k) => [k, base.vend.find((z) => z.n === k)?.s ?? '']}
        onClique={alterna('V')}
        selecionado={F.V}
        filtrado={filtrado}
        contexto={contexto}
      />
      <Secao acoes={<SeletorRecorte valor={KL} onChange={setKL} />}>Lista de clientes</Secao>
      <ListaClientes base={base} ok={ok} K={KL} gerencia={false} contexto={contexto} />
      <VendaOntem base={base} ok={ok} idx={idx} filtrado={filtrado} G={G} contexto={contexto} />
    </>
  );
}

// ---------------------------------------------------------------- clientes
function KpisClientes({ t, carteiraN, carteiraA }: { t: Trio; carteiraN?: number | null; carteiraA?: number }) {
  const o = t.T;
  const part = (k: 'a' | 'nw' | 'rc') => `Papel ${fmtN(t.P[k].size)} · Padrão ${fmtN(t.S[k].size)}`;
  return (
    <Kpis colunas={carteiraN !== undefined ? 6 : 5}>
      {carteiraN !== undefined && (
        <Kpi
          rotulo="Carteira"
          valor={carteiraN == null ? '—' : fmtN(carteiraN)}
          sub={carteiraN ? `${fmtN(carteiraA ?? 0)} atendidos no mês (${fmtP((carteiraA ?? 0) / carteiraN)})` : 'cadastro do SIG'}
        />
      )}
      <Kpi rotulo="Clientes atendidos" valor={fmtN(o.a.size)} sub={part('a')} cor={COR_VENDAS.atendidos} />
      <Kpi rotulo="Clientes novos" valor={fmtN(o.nw.size)} sub={part('nw')} cor={COR_VENDAS.novos} />
      <Kpi rotulo="Clientes recuperados" valor={fmtN(o.rc.size)} sub={part('rc')} cor={COR_VENDAS.recuperados} />
      <Kpi rotulo="Novos + recuperados" valor={fmtN(o.nw.size + o.rc.size)} sub={o.a.size ? `${fmtP((o.nw.size + o.rc.size) / o.a.size)} dos atendidos` : ''} />
      <Kpi rotulo="Venda média por cliente" valor={o.a.size ? fmtR(o.v / o.a.size) : '—'} sub="realizado ÷ clientes atendidos" />
    </Kpis>
  );
}

function GraficosClientes({ base, ok, niveis, atual, alterna, lado }: { base: BaseVendas; ok: (i: number) => boolean; niveis: ('g' | 's' | 'n')[]; atual: Filtro; alterna: (k: keyof Filtro) => (v: string) => void; lado?: boolean }) {
  const ch = { g: (x: VendedoraBase) => x.g, s: (x: VendedoraBase) => x.s, n: (x: VendedoraBase) => x.n };
  const nome = { g: 'gerência', s: 'supervisão', n: 'vendedora' };
  const fk = { g: 'G', s: 'S', n: 'V' } as const;
  if (lado)
    // Abas das gerências: atendidos por supervisão e por vendedora, Total, Papel e Padrão lado a lado.
    return (
      <div className={s.grade2}>
        {niveis.map((nv) => {
          const R = agregar(base, ch[nv], ok);
          const ks = [...R.keys()].sort((a, b) => R.get(b)!.T.a.size - R.get(a)!.T.a.size);
          return (
            <Painel key={nv} titulo={`Clientes atendidos por ${nome[nv]}`} sub="nº de clientes">
              <Barras
                rotulos={ks}
                formato="num"
                atual={atual[fk[nv]]}
                onClique={alterna(fk[nv])}
                series={[
                  { rotulo: 'Total', valores: ks.map((k) => R.get(k)!.T.a.size), cor: COR_VENDAS.atendidos },
                  { rotulo: 'Papel', valores: ks.map((k) => R.get(k)!.P.a.size), cor: COR_VENDAS.P },
                  { rotulo: 'Padrão', valores: ks.map((k) => R.get(k)!.S.a.size), cor: COR_VENDAS.S },
                ]}
              />
            </Painel>
          );
        })}
      </div>
    );
  return (
    <>
      {niveis.map((nv) => {
        const R = agregar(base, ch[nv], ok);
        const ka = [...R.keys()].sort((a, b) => R.get(b)!.T.a.size - R.get(a)!.T.a.size);
        const kn = [...R.keys()].sort((a, b) => R.get(b)!.T.nw.size + R.get(b)!.T.rc.size - (R.get(a)!.T.nw.size + R.get(a)!.T.rc.size));
        return (
          <div className={s.grade2} key={nv}>
            <Painel titulo={`Clientes atendidos por ${nome[nv]}`} sub="nº de clientes">
              <Barras rotulos={ka} formato="num" atual={atual[fk[nv]]} onClique={alterna(fk[nv])} series={[{ rotulo: 'Atendidos', valores: ka.map((k) => R.get(k)!.T.a.size), cor: COR_VENDAS.atendidos }]} />
            </Painel>
            <Painel titulo={`Novos e recuperados por ${nome[nv]}`} sub="nº de clientes">
              <Barras
                rotulos={kn}
                formato="num"
                empilhado
                atual={atual[fk[nv]]}
                onClique={alterna(fk[nv])}
                series={[
                  { rotulo: 'Novos', valores: kn.map((k) => R.get(k)!.T.nw.size), cor: COR_VENDAS.novos },
                  { rotulo: 'Recuperados', valores: kn.map((k) => R.get(k)!.T.rc.size), cor: COR_VENDAS.recuperados },
                ]}
              />
            </Painel>
          </div>
        );
      })}
    </>
  );
}

interface LinhaCli {
  k: string;
  extra: string[];
  t: Trio;
  cart: number | null;
  tipo: 'linha' | 'total';
}
function TabelaClientes({
  base,
  ok,
  titulo,
  primeiras,
  chave,
  extra,
  onClique,
  selecionado,
  filtrado,
  contexto,
}: {
  base: BaseVendas;
  ok: (i: number) => boolean;
  titulo: string;
  primeiras: string[];
  chave: (v: VendedoraBase) => string;
  extra: (k: string) => string[];
  onClique: (k: string) => void;
  selecionado: string | null;
  filtrado: boolean;
  contexto: [string, string][];
}) {
  const R = agregar(base, chave, ok);
  const idxDe = (k: string) => base.vend.map((_, i) => i).filter((i) => ok(i) && chave(base.vend[i]) === k);
  const ks = [...R.keys()].sort((a, b) => R.get(b)!.T.a.size - R.get(a)!.T.a.size);
  const tot = Array(primeiras.length).fill('') as string[];
  tot[0] = filtrado ? 'Total do filtro' : 'Total';
  const linhas: LinhaCli[] = [
    ...ks.map((k): LinhaCli => ({ k, extra: extra(k), t: R.get(k)!, cart: carteira(base, idxDe(k)), tipo: 'linha' })),
    { k: '', extra: tot, t: total(base, ok), cart: carteira(base, base.vend.map((_, i) => i).filter(ok)), tipo: 'total' },
  ];
  const colunas: Coluna<LinhaCli>[] = [
    ...primeiras.map((r, i): Coluna<LinhaCli> => ({ rotulo: r, valor: (l) => l.extra[i] ?? '' })),
    { rotulo: 'Carteira', valor: (l) => l.cart },
    ...(['a', 'nw', 'rc'] as const).flatMap((g) =>
      (['T', 'P', 'S'] as Recorte[]).map((K): Coluna<LinhaCli> => ({ rotulo: NOME_RECORTE[K], grupo: { a: 'Atendidos', nw: 'Novos', rc: 'Recuperados' }[g], valor: (l) => l.t[K][g].size })),
    ),
  ];
  return (
    <Painel titulo={titulo.replace(/ [A-Z ]+$/, '').replace('supervisao', 'supervisão')} sub="clique para filtrar">
      <TabelaCompras classe={s.tabelaVendas}
        titulo={titulo}
        colunas={colunas}
        linhas={linhas}
        chave={(l, i) => `${l.tipo}${l.k}${i}`}
        fixa={(l) => l.tipo === 'total'}
        onLinha={(l) => l.tipo === 'linha' && onClique(l.k)}
        selecionada={(l) => !!selecionado && l.k === selecionado}
        contexto={contexto}
      />
    </Painel>
  );
}

interface LinhaLista {
  cod: number;
  nome: string;
  vend: VendedoraBase;
  sit: 'Novo' | 'Recuperado' | 'Frequente · Atendido' | 'Frequente · Não atendido';
  venda: number;
}
function ListaClientes({ base, ok, K, gerencia, contexto }: { base: BaseVendas; ok: (i: number) => boolean; K: Recorte; gerencia: boolean; contexto: [string, string][] }) {
  const linhas = useMemo(() => {
    const ix = K === 'T' ? 2 : K === 'P' ? 3 : 4;
    const naCart = new Set<string>();
    base.cart.forEach((l, i) => l?.forEach((c) => naCart.add(`${i}|${c}`)));
    const feitos = new Set<string>();
    const r: LinhaLista[] = [];
    // 1) clientes com venda no mês: Novo, Recuperado ou Frequente · Atendido; sem compra na categoria, só se forem da carteira.
    for (const c of base.c) {
      if (!ok(c[0])) continue;
      const k = `${c[0]}|${c[1]}`;
      const st = c[ix] as number;
      const sit = st === 1 ? 'Novo' : st === 2 ? 'Recuperado' : st === 3 ? 'Frequente · Atendido' : naCart.has(k) ? 'Frequente · Não atendido' : null;
      if (!sit) continue;
      feitos.add(k);
      r.push({ cod: base.cli[c[1]][0], nome: base.cli[c[1]][1], vend: base.vend[c[0]], sit, venda: c[5] });
    }
    // 2) carteira sem venda com a vendedora no mês.
    base.cart.forEach((l, i) => {
      if (!l || !ok(i)) return;
      for (const c of l) {
        const k = `${i}|${c}`;
        if (feitos.has(k)) continue;
        feitos.add(k);
        r.push({ cod: base.cli[c][0], nome: base.cli[c][1], vend: base.vend[i], sit: 'Frequente · Não atendido', venda: 0 });
      }
    });
    return r.sort((a, b) => b.venda - a.venda);
  }, [base, ok, K]);
  const conta = (x: LinhaLista['sit']) => linhas.filter((l) => l.sit === x).length;
  const colunas: Coluna<LinhaLista>[] = [
    { rotulo: 'Cód.', valor: (l) => String(l.cod) },
    { rotulo: 'Cliente', valor: (l) => l.nome },
    { rotulo: 'Vendedora', valor: (l) => l.vend.n },
    { rotulo: 'Supervisão', valor: (l) => l.vend.s },
    ...(gerencia ? [{ rotulo: 'Gerência', valor: (l: LinhaLista) => l.vend.g }] : []),
    {
      rotulo: 'Situação',
      valor: (l) => l.sit,
      mostrar: (l) =>
        l.sit.startsWith('Frequente') ? (
          <span className={s.situacao}>
            <span className={s.etiqueta} data-tipo="frequente">
              Frequente
            </span>
            <span className={s.marca} data-ok={l.sit.endsWith('· Atendido')}>
              {l.sit.endsWith('· Atendido') ? 'Atendido' : 'Não atendido'}
            </span>
          </span>
        ) : (
          <span className={s.etiqueta} data-tipo={l.sit === 'Novo' ? 'novo' : 'recuperado'}>
            {l.sit}
          </span>
        ),
    },
    { rotulo: 'Venda do cliente com a vendedora no mês', valor: (l) => Math.round(l.venda * 100) / 100, casas: 2 },
  ];
  return (
    <Painel
      titulo={`Lista de clientes · ${NOME_RECORTE[K]}`}
      sub={`${fmtN(linhas.length)}: ${fmtN(conta('Novo'))} novos, ${fmtN(conta('Recuperado'))} recuperados, ${fmtN(conta('Frequente · Atendido'))} frequentes atendidos, ${fmtN(conta('Frequente · Não atendido'))} frequentes não atendidos`}
    >
      <TabelaCompras classe={s.tabelaVendas} titulo={`Lista de clientes ${NOME_RECORTE[K]}`} colunas={colunas} linhas={linhas} chave={(l, i) => `${l.cod}-${l.vend.n}-${i}`} limite={500} altura={560} contexto={contexto} />
    </Painel>
  );
}

// ---------------------------------------------------------------- aba Clientes
function AbaClientes({ base, ok, idx, F, alterna, contexto }: { base: BaseVendas; ok: (i: number) => boolean; idx: number[]; F: Filtro; alterna: (k: keyof Filtro) => (v: string) => void; contexto: [string, string][] }) {
  const [K, setK] = useState<Recorte>('T');
  const t = total(base, ok);
  const filtrado = !!(F.G || F.S || F.V);
  const cN = carteira(base, idx);
  const linhasResumo = (['T', 'P', 'S'] as Recorte[]).map((k) => ({ k, o: t[k] }));
  return (
    <>
      <KpisClientes t={t} carteiraN={cN} carteiraA={carteiraAtendida(base, idx)} />
      <Painel titulo="Clientes · Total, Papel e Padrão">
        <TabelaCompras classe={s.tabelaVendas}
          titulo="Clientes Total Papel Padrao"
          linhas={linhasResumo}
          chave={(l) => l.k}
          limite={0}
          contexto={contexto}
          colunas={[
            { rotulo: 'Recorte', valor: (l) => NOME_RECORTE_LONGO[l.k] },
            { rotulo: 'Carteira', valor: (l) => (l.k === 'T' ? cN : null) },
            { rotulo: 'Atendidos', valor: (l) => l.o.a.size },
            { rotulo: 'Novos', valor: (l) => l.o.nw.size },
            { rotulo: 'Recuperados', valor: (l) => l.o.rc.size },
            { rotulo: '(Novos + recup.) ÷ atend.', valor: (l) => (l.o.a.size ? Math.round(((l.o.nw.size + l.o.rc.size) / l.o.a.size) * 1000) / 10 : null), mostrar: (l) => fmtP(l.o.a.size ? (l.o.nw.size + l.o.rc.size) / l.o.a.size : null) },
            { rotulo: 'Realizado', grupo: 'R$', valor: (l) => Math.round(l.o.v) },
            { rotulo: 'Venda média por cliente', grupo: 'R$', valor: (l) => (l.o.a.size ? Math.round(l.o.v / l.o.a.size) : null) },
          ]}
        />
      </Painel>
      <GraficosClientes base={base} ok={ok} niveis={['g', 's']} atual={F} alterna={alterna} />
      <TabelaClientes base={base} ok={ok} titulo="Clientes por gerencia" primeiras={['Gerência']} chave={(x) => x.g} extra={(k) => [k]} onClique={alterna('G')} selecionado={F.G} filtrado={filtrado} contexto={contexto} />
      <TabelaClientes
        base={base}
        ok={ok}
        titulo="Clientes por supervisao"
        primeiras={['Supervisão', 'Gerência']}
        chave={(x) => x.s}
        extra={(k) => [k, uniq(base.vend.filter((z) => z.s === k).map((z) => z.g)).join(' / ')]}
        onClique={alterna('S')}
        selecionado={F.S}
        filtrado={filtrado}
        contexto={contexto}
      />
      <TabelaClientes
        base={base}
        ok={ok}
        titulo="Clientes por vendedora"
        primeiras={['Vendedora', 'Supervisão', 'Gerência']}
        chave={(x) => x.n}
        extra={(k) => {
          const x = base.vend.find((z) => z.n === k);
          return [k, x?.s ?? '', x?.g ?? ''];
        }}
        onClique={alterna('V')}
        selecionado={F.V}
        filtrado={filtrado}
        contexto={contexto}
      />
      <Secao acoes={<SeletorRecorte valor={K} onChange={setK} />}>Lista de clientes</Secao>
      <ListaClientes base={base} ok={ok} K={K} gerencia contexto={contexto} />
    </>
  );
}

// ---------------------------------------------------------------- venda de ontem
interface LinhaOntem {
  k: string;
  extra: string[];
  t: TrioOntem;
  cart: number | null;
  tipo: 'linha' | 'total';
}
function VendaOntem({ base, ok, idx, filtrado, G, contexto }: { base: BaseVendas; ok: (i: number) => boolean; idx: number[]; filtrado: boolean; G: string; contexto: [string, string][] }) {
  const [K, setK] = useState<Recorte>('T');
  const tot = agregarOntem(base, () => 't', ok).get('t') ?? { T: { v: 0, c: 0, p: new Set<number>(), mk: null }, P: { v: 0, c: 0, p: new Set<number>(), mk: null }, S: { v: 0, c: 0, p: new Set<number>(), mk: null } };
  const cN = carteira(base, idx);
  const o = tot.T;
  const mkCat = (k: 'S' | 'P') => (
    <>
      <div className={s.termoRotulo}>
        {NOME_RECORTE[k]} · meta {fmtP(base.metas.markup[k]).replace(',0', '')}
      </div>
      <Termometro p={tot[k].mk != null ? tot[k].mk! / base.metas.markup[k] : null} rotulo={fmtP(tot[k].mk)} />
    </>
  );
  const tabela = (titulo: string, primeiras: string[], chave: (v: VendedoraBase) => string, extra: (k: string) => string[]) => {
    const R = agregarOntem(base, chave, ok);
    const idxDe = (k: string) => base.vend.map((_, i) => i).filter((i) => ok(i) && chave(base.vend[i]) === k);
    const ks = [...R.keys()].sort((a, b) => R.get(b)![K].v - R.get(a)![K].v);
    const t0 = Array(primeiras.length).fill('') as string[];
    t0[0] = filtrado ? 'Total do filtro' : 'Total';
    const linhas: LinhaOntem[] = [...ks.map((k): LinhaOntem => ({ k, extra: extra(k), t: R.get(k)!, cart: carteira(base, idxDe(k)), tipo: 'linha' })), { k: '', extra: t0, t: tot, cart: cN, tipo: 'total' }];
    const mk = (rot: string, KK: Recorte): Coluna<LinhaOntem> => ({
      rotulo: rot,
      valor: (l) => (l.t[KK].mk == null ? null : Math.round(l.t[KK].mk! * 1000) / 10),
      mostrar: (l) => {
        const alvo = mkMeta(base, KK);
        return alvo ? <Termometro p={l.t[KK].mk != null ? l.t[KK].mk! / alvo : null} rotulo={fmtP(l.t[KK].mk)} /> : fmtP(l.t[KK].mk);
      },
    });
    const colunas: Coluna<LinhaOntem>[] = [
      ...primeiras.map((r, i): Coluna<LinhaOntem> => ({ rotulo: r, valor: (l) => l.extra[i] ?? '' })),
      { rotulo: 'Carteira', valor: (l) => l.cart },
      { rotulo: 'Positivação', valor: (l) => l.t[K].p.size },
      { rotulo: 'Realizado (R$)', valor: (l) => Math.round(l.t[K].v) },
      ...(K === 'T'
        ? [
            { rotulo: '% Papel', valor: (l: LinhaOntem) => (l.t.T.v ? Math.round((l.t.P.v / l.t.T.v) * 1000) / 10 : null), mostrar: (l: LinhaOntem) => fmtP(l.t.T.v ? l.t.P.v / l.t.T.v : null) },
            { ...mk('Total', 'T'), grupo: 'Markup' },
            { ...mk(`Padrão ${fmtP(base.metas.markup.S).replace(',0', '')}`, 'S'), grupo: 'Markup' },
            { ...mk(`Papel ${fmtP(base.metas.markup.P).replace(',0', '')}`, 'P'), grupo: 'Markup' },
          ]
        : [mk('Markup', K)]),
    ];
    return (
      <Painel titulo={`${titulo} · ${NOME_RECORTE[K]}`}>
        <TabelaCompras classe={s.tabelaVendas} titulo={`Venda de ontem ${titulo} ${G} ${NOME_RECORTE[K]}`} colunas={colunas} linhas={linhas} chave={(l, i) => `${l.tipo}${l.k}${i}`} fixa={(l) => l.tipo === 'total'} contexto={contexto} />
      </Painel>
    );
  };
  return (
    <>
      <Secao acoes={base.ontem ? <SeletorRecorte valor={K} onChange={setK} /> : undefined}>Venda de ontem{base.ontem ? ` · ${dataBR(base.ontem)}` : ''}</Secao>
      {!base.ontem ? (
        <div className={s.nota}>Ainda não há notas de dias anteriores neste mês.</div>
      ) : (
        <>
          <Kpis colunas={4}>
            <Kpi rotulo="Carteira" valor={cN == null ? '—' : fmtN(cN)} sub="Normal, Suspenso, Bloqueado e Inativo no SIG" />
            <Kpi rotulo="Positivação" valor={fmtN(o.p.size)} sub={`Papel ${fmtN(tot.P.p.size)} · Padrão ${fmtN(tot.S.p.size)}${cN ? ` · ${fmtP(o.p.size / cN)} da carteira` : ''}`} cor={COR_VENDAS.novos} />
            <Kpi rotulo="Realizado" valor={fmtR(o.v)} sub={o.v ? `Papel ${fmtP(tot.P.v / o.v)} · Padrão ${fmtP(tot.S.v / o.v)}` : 'venda do dia em R$'} />
            <Kpi rotulo="Markup total" valor={fmtP(o.mk)}>
              {mkCat('S')}
              {mkCat('P')}
            </Kpi>
          </Kpis>
          {tabela('Ontem por supervisão', ['Supervisão'], (x) => x.s, (k) => [k])}
          {tabela('Ontem por vendedora', ['Vendedora', 'Supervisão'], (x) => x.n, (k) => [k, base.vend.find((z) => z.n === k)?.s ?? ''])}
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------- notas
function Notas({ base }: { base: BaseVendas }) {
  const janela = [1, 2, 3].map((n) => nomeMes(somarMeses(base.mes, -n)).split('/')[0].toLowerCase()).reverse();
  return (
    <div className={s.nota}>
      <b>Fonte.</b> SIG2000, gerencial de vendas (notas faturadas da empresa 1), {nomeMes(base.mes)}
      {base.ate ? ` até ${dataBR(base.ate)}` : ''}, gravado pelo robô às 06:30, 09:30, 12:30, 15:30 e 19:00. O painel fecha sempre no dia anterior: as notas de hoje não
      entram no realizado, nos clientes nem na projeção (o dia em andamento fica no Ao vivo). Devoluções entram com valor negativo. Gerência e supervisão vêm da tabela
      de equipes (Vendas → Parâmetros); vendedoras fora dela aparecem como “{NAO_CADASTRADA}”
      {base.naoCadastradas.length ? `: ${base.naoCadastradas.join(', ')}` : ''}.
      <br />
      <b>Metas.</b> A meta da gerência vale quando o recorte tem a gerência inteira; a da supervisão, quando tem a supervisão inteira; nos demais recortes, a soma das
      metas das vendedoras. Meta total = Padrão + Papel. % de atingimento = realizado do recorte ÷ meta do recorte. Falta = meta − realizado (zero quando a meta já foi batida).
      <br />
      <b>Meta do dia (reajustada).</b> = falta para a meta do mês ÷ {diasRestantes(base.du)} dias úteis restantes ({base.du.tot} no mês, menos {base.du.antesDeHoje} antes de hoje;
      hoje conta como restante). Muda todo dia com o progresso: vender acima da meta do dia baixa a de amanhã, vender abaixo sobe. É a mesma do Ao vivo.
      <br />
      <b>Projeção.</b> Venda projetada = realizado ÷ {base.du.pas} dias úteis fechados (até ontem) × {base.du.tot} dias úteis do mês (calendário em Parâmetros).
      <br />
      <b>Markup e margem.</b> Markup = venda ÷ custo − 1; margem = 1 − custo ÷ venda. Metas de markup: Padrão {fmtP(base.metas.markup.S)}, Papel {fmtP(base.metas.markup.P)}.
      Papel = códigos Chamex (Parâmetros); Padrão = os demais itens.
      <br />
      <b>Clientes.</b> Atendido = venda líquida positiva no mês com a vendedora. Novo = sem nenhuma compra antes do mês
      {base.desde ? ` (histórico desde ${nomeMes(base.desde).toLowerCase()})` : ' (histórico ainda não carregado: todos aparecem como novos)'}. Recuperado = já comprou, mas
      não em {janela.join(', ')} (os {MESES_RECUPERADO} meses anteriores). Em Papel e Padrão a regra olha só a categoria. Carteira = cadastro de clientes do SIG (Normal,
      Venda suspensa, Bloqueado, Inativo) ligado à vendedora.
      <br />
      <b>Venda de ontem.</b> Último dia com notas antes de hoje. Positivação = clientes com venda líquida positiva no dia que ainda não tinham comprado com a mesma
      vendedora no mês (na categoria). <b>Ticket médio</b> (aba Andressa) = realizado ÷ notas com venda.
    </div>
  );
}
