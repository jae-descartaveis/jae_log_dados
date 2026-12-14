'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { marcarDiaUtil, salvarChamex, salvarEquipes, salvarMetas, type Resposta } from '@/app/(vendas)/vendas/parametros/acoes';
import d from '@/components/monitoramento/dashboard/dashboard.module.css';
import type { LinhaEquipe } from '@/lib/vendas/parametros';
import { fmtN, nomeMes, type Metas, type ValorMeta } from '@/lib/vendas/regras';
import { Painel } from './ui';
import s from './vendas.module.css';

/**
 * Parâmetros do Vendas (11/12/2026): o que antes ficava copiado dentro dos dois artefatos (equipes, Chamex, metas,
 * dias úteis) e agora existe uma vez só, no banco. Operador: metas. Administrador: tudo.
 */

export interface Coleta {
  inicio: string;
  fim: string | null;
  ok: boolean | null;
  origem: string;
  erro: string | null;
  resumo: Record<string, unknown> | null;
}
interface Props {
  mes: string;
  meses: string[];
  admin: boolean;
  equipes: LinhaEquipe[];
  chamex: string[];
  metas: Metas;
  dias: [string, boolean][];
  coletas: Coleta[];
}
interface LinhaMeta {
  a: string;
  b: string;
  S: number;
  P: number;
}

const brl = (v: number) => 'R$ ' + fmtN(v);
const numero = (t: string) => Number(t.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0;

function Mensagem({ r }: { r: Resposta | null }) {
  if (!r) return null;
  return r.ok ? <div className={s.nota}>{r.msg}</div> : <div className={s.erro}>{r.erro}</div>;
}

export function ParametrosVendas(p: Props) {
  const router = useRouter();
  return (
    <>
      <div className={d.filtros}>
        <label className={d.campo}>
          <span className="rotulo">Mês das metas e dos dias úteis</span>
          <select value={p.mes} onChange={(e) => router.push(`/vendas/parametros?mes=${e.target.value}`)}>
            {p.meses.map((m) => (
              <option key={m} value={m}>
                {nomeMes(m)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <main className={d.conteudo}>
        <EditorMetas key={`m${p.mes}`} mes={p.mes} metas={p.metas} equipes={p.equipes} />
        <Calendario key={`c${p.mes}`} mes={p.mes} dias={p.dias} admin={p.admin} />
        {p.admin && <EditorEquipes equipes={p.equipes} />}
        {p.admin && <EditorChamex chamex={p.chamex} />}
        <Coletas coletas={p.coletas} />
      </main>
    </>
  );
}

// ---------------------------------------------------------------- metas
function EditorMetas({ mes, metas, equipes }: { mes: string; metas: Metas; equipes: LinhaEquipe[] }) {
  const ini = (r: Record<string, ValorMeta>, dividir: boolean): LinhaMeta[] =>
    Object.entries(r)
      .map(([k, v]) => {
        const [a, b] = dividir ? k.split('|') : [k, ''];
        return { a, b: b ?? '', S: v.S, P: v.P };
      })
      .sort((x, y) => x.a.localeCompare(y.a, 'pt-BR') || x.b.localeCompare(y.b, 'pt-BR'));
  const [g, setG] = useState(() => ini(metas.gerencia, false));
  const [sp, setSp] = useState(() => ini(metas.supervisao, true));
  const [v, setV] = useState(() => ini(metas.vendedora, false));
  const [mk, setMk] = useState({ S: String(Math.round(metas.markup.S * 1000) / 10), P: String(Math.round(metas.markup.P * 1000) / 10) });
  const [r, setR] = useState<Resposta | null>(null);
  const [pend, start] = useTransition();
  const gerencias = useMemo(() => [...new Set(equipes.map((e) => e.gerencia))].sort(), [equipes]);
  const supervisoes = useMemo(() => [...new Set(equipes.map((e) => e.supervisao))].sort(), [equipes]);
  const vendedoras = useMemo(() => equipes.map((e) => e.vendedora).sort(), [equipes]);
  const total = g.reduce((x, l) => ({ S: x.S + l.S, P: x.P + l.P }), { S: 0, P: 0 });
  const vazio = !g.length && !sp.length && !v.length;

  const salvar = () =>
    start(async () => {
      const obj = (ls: LinhaMeta[], juntar: boolean) => Object.fromEntries(ls.filter((l) => l.a.trim()).map((l) => [juntar ? `${l.a.trim()}|${l.b.trim()}` : l.a.trim(), { S: l.S, P: l.P }]));
      setR(await salvarMetas(mes, { gerencia: obj(g, false), supervisao: obj(sp, true), vendedora: obj(v, false) }, { S: numero(mk.S) / 100, P: numero(mk.P) / 100 }));
    });

  const tabela = (titulo: string, ls: LinhaMeta[], set: (l: LinhaMeta[]) => void, colA: string, opA: string[], colB?: string, opB?: string[]) => {
    const muda = (i: number, k: keyof LinhaMeta, val: string) => set(ls.map((l, j) => (j === i ? { ...l, [k]: k === 'S' || k === 'P' ? Number(val) || 0 : val } : l)));
    const id = titulo.replace(/\W/g, '');
    return (
      <div>
        <div className={s.secao}>{titulo}</div>
        <datalist id={`${id}a`}>
          {opA.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
        {opB && (
          <datalist id={`${id}b`}>
            {opB.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        )}
        <div className={d.tabelaCaixa}>
          <table className={`${d.tabela} ${s.tabelaForm}`}>
            <thead>
              <tr>
                <th>{colA}</th>
                {colB && <th>{colB}</th>}
                <th data-num="true" className={s.colValor}>
                  Padrão (R$)
                </th>
                <th data-num="true" className={s.colValor}>
                  Papel (R$)
                </th>
                <th data-num="true" className={s.colValor}>
                  Total (R$)
                </th>
                <th className={s.colAcao} />
              </tr>
            </thead>
            <tbody>
              {ls.map((l, i) => (
                <tr key={i}>
                  <td>
                    <input className={s.campoTexto} list={`${id}a`} value={l.a} onChange={(e) => muda(i, 'a', e.target.value)} />
                  </td>
                  {colB && (
                    <td>
                      <input className={s.campoTexto} list={`${id}b`} value={l.b} onChange={(e) => muda(i, 'b', e.target.value)} />
                    </td>
                  )}
                  <td>
                    <input className={s.campoNum} type="number" min={0} step={1000} value={l.S} onChange={(e) => muda(i, 'S', e.target.value)} />
                  </td>
                  <td>
                    <input className={s.campoNum} type="number" min={0} step={1000} value={l.P} onChange={(e) => muda(i, 'P', e.target.value)} />
                  </td>
                  <td data-num="true">{fmtN(l.S + l.P)}</td>
                  <td>
                    <button type="button" className={`${d.botao} ${s.botaoLinha}`} onClick={() => set(ls.filter((_, j) => j !== i))}>
                      Tirar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" className={d.botao} style={{ marginTop: 8 }} onClick={() => set([...ls, { a: '', b: '', S: 0, P: 0 }])}>
          Acrescentar linha
        </button>
      </div>
    );
  };

  return (
    <Painel
      titulo={`Metas de ${nomeMes(mes)}`}
      sub="A meta da gerência não é a soma das supervisões: vale quando o recorte tem a gerência inteira. Supervisão vale quando o recorte tem a supervisão inteira; nos demais, a soma das vendedoras."
      acoes={
        <button type="button" className={`${d.botao} ${d.botaoPrim}`} onClick={salvar} disabled={pend}>
          {pend ? 'Gravando…' : 'Gravar metas do mês'}
        </button>
      }
    >
      <Mensagem r={r} />
      {vazio && <div className={s.aviso}>Ainda não há metas de {nomeMes(mes)}. Preencha abaixo ou carregue o arquivo de parâmetros pelo terminal (npm run vendas-parametros).</div>}
      <div className={s.kpiSub} style={{ margin: '4px 0 10px' }}>
        Total da companhia (soma das gerências): Padrão {brl(total.S)} · Papel {brl(total.P)} · Total {brl(total.S + total.P)}
      </div>
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end', marginBottom: 16 }}>
        <label className={d.campo}>
          <span className="rotulo">Meta de markup Padrão (%)</span>
          <input className={s.campoNum} inputMode="decimal" value={mk.S} onChange={(e) => setMk({ ...mk, S: e.target.value })} />
        </label>
        <label className={d.campo}>
          <span className="rotulo">Meta de markup Papel (%)</span>
          <input className={s.campoNum} inputMode="decimal" value={mk.P} onChange={(e) => setMk({ ...mk, P: e.target.value })} />
        </label>
      </div>
      {tabela('Por gerência', g, setG, 'Gerência', gerencias)}
      {tabela('Por supervisão', sp, setSp, 'Gerência', gerencias, 'Supervisão', supervisoes)}
      {tabela('Por vendedora', v, setV, 'Vendedora (nome no SIG)', vendedoras)}
    </Painel>
  );
}

// ---------------------------------------------------------------- dias úteis
function Calendario({ mes, dias, admin }: { mes: string; dias: [string, boolean][]; admin: boolean }) {
  const [mapa, setMapa] = useState(() => new Map(dias));
  const [r, setR] = useState<Resposta | null>(null);
  const [pend, start] = useTransition();
  const ano = Number(mes.slice(0, 4)),
    m = Number(mes.slice(5, 7));
  const n = new Date(ano, m, 0).getDate();
  const primeiro = new Date(ano, m - 1, 1).getDay();
  const uteis = [...mapa.values()].filter(Boolean).length;
  const alterna = (data: string) =>
    start(async () => {
      const novo = !mapa.get(data);
      const res = await marcarDiaUtil(data, novo);
      setR(res);
      if (res.ok) setMapa(new Map(mapa).set(data, novo));
    });
  return (
    <Painel
      titulo={`Dias úteis de ${nomeMes(mes)}: ${uteis}`}
      sub={admin ? 'Clique num dia para marcar ou desmarcar como útil. O robô cria os dias (segunda a sexta, menos os feriados do SIG) e não mexe no que foi marcado aqui.' : 'Definidos pelo administrador do Vendas.'}
    >
      <Mensagem r={r} />
      {!dias.length ? (
        <div className={s.aviso}>O calendário deste mês ainda não foi criado. O robô cria o mês atual e o seguinte a cada coleta.</div>
      ) : (
        <div className={s.calendario}>
          {['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((x) => (
            <span key={x}>{x}</span>
          ))}
          {Array.from({ length: primeiro }, (_, i) => (
            <span key={`v${i}`} />
          ))}
          {Array.from({ length: n }, (_, i) => {
            const data = `${mes}-${String(i + 1).padStart(2, '0')}`;
            return (
              <button key={data} type="button" data-util={!!mapa.get(data)} disabled={!admin || pend || !mapa.has(data)} onClick={() => alterna(data)} title={mapa.get(data) ? 'Dia útil' : 'Não útil'}>
                {i + 1}
              </button>
            );
          })}
        </div>
      )}
    </Painel>
  );
}

// ---------------------------------------------------------------- equipes
function EditorEquipes({ equipes }: { equipes: LinhaEquipe[] }) {
  const [ls, setLs] = useState<LinhaEquipe[]>(() => equipes.map((e) => ({ ...e, acompanha: e.acompanha ?? '' })));
  const [busca, setBusca] = useState('');
  const [colar, setColar] = useState('');
  const [r, setR] = useState<Resposta | null>(null);
  const [pend, start] = useTransition();
  const muda = (i: number, k: keyof LinhaEquipe, v: string) => setLs(ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const q = busca.trim().toUpperCase();
  const lerColado = () => {
    // Colado do Excel: VENDEDORA, SUPERVISÃO, GERÊNCIA [, acompanha] (tab entre colunas). Cabeçalho é ignorado.
    const novas = colar
      .split(/\r?\n/)
      .map((x) => x.split('\t').map((c) => c.trim()))
      .filter((c) => c.length >= 3 && c[0] && !/^vendedor/i.test(c[0]))
      .map((c): LinhaEquipe => ({ vendedora: c[0], supervisao: c[1], gerencia: c[2], acompanha: c[3] ?? '' }));
    if (!novas.length) return setR({ ok: false, erro: 'Não achei linhas com 3 colunas (vendedora, supervisão, gerência) no texto colado.' });
    setLs(novas);
    setColar('');
    setR({ ok: true, msg: `${novas.length} linhas lidas. Confira e clique em Gravar equipes.` });
  };
  return (
    <Painel
      titulo={`Equipes (${ls.length} vendedoras)`}
      sub="Vendedora como aparece no SIG, supervisão e gerência. Acompanha: a vendedora aparece na aba dessa gerência só para acompanhamento, fora do total (ex.: ANAMARIA2 na Lisandra)."
      acoes={
        <button type="button" className={`${d.botao} ${d.botaoPrim}`} disabled={pend} onClick={() => start(async () => setR(await salvarEquipes(ls)))}>
          {pend ? 'Gravando…' : 'Gravar equipes'}
        </button>
      }
    >
      <Mensagem r={r} />
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
        <label className={d.campo} style={{ width: 220 }}>
          <span className="rotulo">Procurar</span>
          <input className={s.campoTexto} value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <label className={d.campo} style={{ flex: 1, minWidth: 280 }}>
          <span className="rotulo">Ou cole a planilha VENDEDORAS POR EQUIPE (vendedora, supervisão, gerência) para trocar a lista</span>
          <textarea rows={2} value={colar} onChange={(e) => setColar(e.target.value)} className={s.campoArea} />
        </label>
        <button type="button" className={d.botao} onClick={lerColado} disabled={!colar.trim()}>
          Ler colado
        </button>
      </div>
      <div className={d.tabelaCaixa}>
        <table className={`${d.tabela} ${s.tabelaForm}`}>
          <thead>
            <tr>
              <th>Vendedora</th>
              <th>Supervisão</th>
              <th>Gerência</th>
              <th>Acompanha</th>
              <th className={s.colAcao} />
            </tr>
          </thead>
          <tbody>
            {ls.map((l, i) =>
              q && !`${l.vendedora} ${l.supervisao} ${l.gerencia}`.toUpperCase().includes(q) ? null : (
                <tr key={i}>
                  {(['vendedora', 'supervisao', 'gerencia', 'acompanha'] as const).map((k) => (
                    <td key={k}>
                      <input className={s.campoTexto} value={l[k] ?? ''} onChange={(e) => muda(i, k, e.target.value)} />
                    </td>
                  ))}
                  <td>
                    <button type="button" className={`${d.botao} ${s.botaoLinha}`} onClick={() => setLs(ls.filter((_, j) => j !== i))}>
                      Tirar
                    </button>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      <button type="button" className={d.botao} style={{ marginTop: 8 }} onClick={() => setLs([...ls, { vendedora: '', supervisao: '', gerencia: '', acompanha: '' }])}>
        Acrescentar vendedora
      </button>
    </Painel>
  );
}

// ---------------------------------------------------------------- Chamex
function EditorChamex({ chamex }: { chamex: string[] }) {
  const [t, setT] = useState(chamex.join('\n'));
  const [r, setR] = useState<Resposta | null>(null);
  const [pend, start] = useTransition();
  const cods = t.split(/[\s,;]+/).filter(Boolean);
  return (
    <Painel
      titulo={`Papel: códigos Chamex (${cods.length})`}
      sub="Código do produto no SIG (PRO_OUTRO), um por linha. Item com código desta lista conta como Papel; os demais, como Padrão."
      acoes={
        <button type="button" className={`${d.botao} ${d.botaoPrim}`} disabled={pend} onClick={() => start(async () => setR(await salvarChamex(cods)))}>
          {pend ? 'Gravando…' : 'Gravar códigos'}
        </button>
      }
    >
      <Mensagem r={r} />
      <textarea rows={8} value={t} onChange={(e) => setT(e.target.value)} className={s.campoArea} style={{ width: 260 }} />
    </Painel>
  );
}

// ---------------------------------------------------------------- coletas
/** Resumo da coleta numa linha (o texto inteiro aparece ao passar o mouse). */
const resumoColeta = (c: Coleta) =>
  c.erro ??
  (c.resumo
    ? Object.entries(c.resumo)
        .map(([k, v]) => `${k}: ${typeof v === 'object' && v ? Object.entries(v as Record<string, unknown>).map(([a, b]) => `${a} ${Array.isArray(b) ? b.join(', ') : b}`).join(', ') : v}`)
        .join(' · ')
    : '');

function Coletas({ coletas }: { coletas: Coleta[] }) {
  const h = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—');
  return (
    <Painel titulo="Últimas coletas do SIG2000" sub="O robô roda às 06:30, 09:30, 12:30, 15:30 e 19:00, de segunda a sábado (GitHub Actions).">
      <div className={d.tabelaCaixa}>
        <table className={`${d.tabela} ${s.tabelaColetas}`}>
          <thead>
            <tr>
              <th>Início</th>
              <th>Fim</th>
              <th>Situação</th>
              <th>Origem</th>
              <th>Resumo</th>
            </tr>
          </thead>
          <tbody>
            {coletas.map((c, i) => (
              <tr key={i}>
                <td>{h(c.inicio)}</td>
                <td>{h(c.fim)}</td>
                <td style={{ color: c.ok === false ? 'var(--vermelho)' : undefined }}>{c.ok == null ? 'rodando ou interrompida' : c.ok ? 'ok' : 'erro'}</td>
                <td>{c.origem}</td>
                <td className={s.colResumo} title={resumoColeta(c)}>
                  {resumoColeta(c)}
                </td>
              </tr>
            ))}
            {!coletas.length && (
              <tr>
                <td colSpan={5}>Nenhuma coleta registrada ainda.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Painel>
  );
}
