'use client';

import { BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip, type ChartOptions } from 'chart.js';
import { useMemo, useState } from 'react';
import { Bar } from 'react-chartjs-2';
import { COR_POSICAO, COR_SERIES, CURVAS, FORA_DO_TODOS, POSICOES, SEM_COMPRADOR, type DadosCompras, type ItemCompras, type OpcoesReferencia, type Posicao } from '@/lib/compras/tipos';
import { SeletorReferencia } from './SeletorReferencia';
import { COR } from '@/lib/ui/cores';
// Mesma base visual do dashboard do Monitoramento (abas, KPIs, painéis, tabelas).
import d from '@/components/monitoramento/dashboard/dashboard.module.css';
import s from './compras.module.css';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

const ABAS = ['Visão geral', 'Famílias', 'Ações de compra', 'Excesso e encalhados'] as const;
const FAIXAS: [string, number, number][] = [
  ['≤ 7 d', -Infinity, 7],
  ['8–15 d', 7, 15],
  ['16–30 d', 15, 30],
  ['31–60 d', 30, 60],
  ['61–90 d', 60, 90],
  ['> 90 d', 90, Infinity],
];
const n0 = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const n1 = (v: number | null) => (v === null ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }));
const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const dm = (iso: string) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function opcoes(o: { empilhado?: boolean; horizontal?: boolean; legenda?: boolean; onClick?: (i: number) => void } = {}): ChartOptions<'bar'> {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    indexAxis: o.horizontal ? 'y' : 'x',
    interaction: { mode: 'index', intersect: false },
    onClick: o.onClick ? (_e, el) => el[0] && o.onClick!(el[0].index) : undefined,
    plugins: {
      legend: { display: o.legenda ?? true, position: 'top', align: 'start', labels: { boxWidth: 10, boxHeight: 10, useBorderRadius: false } },
      tooltip: { cornerRadius: 0 },
    },
    scales: {
      x: { stacked: o.empilhado, grid: { display: !!o.horizontal, color: COR.borda }, border: { color: COR.borda } },
      y: { stacked: o.empilhado, beginAtZero: true, grid: { display: !o.horizontal, color: COR.borda }, border: { display: false } },
    },
  };
}

function Grafico({ altura = 240, ...p }: { altura?: number } & React.ComponentProps<typeof Bar>) {
  return (
    <div className={d.grafico} style={{ height: altura }}>
      <Bar {...p} />
    </div>
  );
}

function Painel({ titulo, sub, acao, children }: { titulo: string; sub?: string; acao?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={d.painel}>
      <div className={d.painelCab}>
        <div>
          <h2 className="rotulo">{titulo}</h2>
          {sub && <div className={d.painelSub}>{sub}</div>}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

function Chip({ p }: { p: Posicao }) {
  return (
    <span className={s.chip}>
      <i style={{ background: COR_POSICAO[p] }} />
      {p}
    </span>
  );
}

function TabelaItens({ itens, colunas, vazio = 'Nenhum item.' }: { itens: ItemCompras[]; colunas?: ('chegada' | 'encalhe' | 'atipica' | 'sugestao')[]; vazio?: string }) {
  const tem = (c: string) => colunas?.includes(c as never);
  return (
    <div className={d.tabelaCaixa} style={{ maxHeight: 380 }}>
      <table className={d.tabela}>
        <thead>
          <tr>
            <th data-num="true">Cód. Compras</th>
            <th>Código</th>
            <th>Produto</th>
            <th>Comprador</th>
            <th>Curva</th>
            <th>Posição</th>
            {tem('encalhe') && <th>Situação</th>}
            <th data-num="true">Estoque</th>
            <th data-num="true">Pendentes</th>
            <th data-num="true">Média/dia</th>
            <th data-num="true">Dias</th>
            {tem('atipica') && <th data-num="true">Projeção</th>}
            {tem('sugestao') && <th data-num="true">Sugestão</th>}
            {tem('chegada') && <th>Chegada</th>}
          </tr>
        </thead>
        <tbody>
          {itens.slice(0, 200).map((i) => (
            <tr key={i.grupo}>
              <td data-num="true">{i.grupo}</td>
              <td className="mono" title={i.itens.length > 1 ? `Grupo com ${i.itens.length} itens: ${i.itens.join(', ')}` : undefined}>
                {i.codigo}
                {i.itens.length > 1 ? ` +${i.itens.length - 1}` : ''}
              </td>
              <td title={i.observacao ? `${i.descricao}
Observação: ${i.observacao}` : i.descricao}>{i.descricao}</td>
              <td>{i.comprador}</td>
              <td>{i.curva}</td>
              <td>
                <Chip p={i.posicao} />
              </td>
              {tem('encalhe') && <td>{i.encalhe}</td>}
              <td data-num="true">{n0(i.estoque)}</td>
              <td data-num="true">{n0(i.pendentes)}</td>
              <td data-num="true">{n1(i.mediaDiaria)}</td>
              <td data-num="true">{n1(i.diasEstoque)}</td>
              {tem('atipica') && <td data-num="true">{n0(i.projecao)}</td>}
              {tem('sugestao') && <td data-num="true">{n0(i.sugestao)}</td>}
              {tem('chegada') && <td>{i.chegada ? dm(i.chegada) : '—'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {!itens.length && <div className={d.vazio}>{vazio}</div>}
    </div>
  );
}

/**
 * Compras (07/12/2026): as 4 abas do artefato diário (Visão geral, Famílias, Ações de compra, Excesso e encalhados)
 * com os números calculados de verdade (coleta do SIG2000 + cadastro da planilha; regras em docs/compras/REGRAS.md).
 */
export function PainelCompras({ dados, escolhas }: { dados: DadosCompras; escolhas: OpcoesReferencia }) {
  const { hoje, meses: MESES } = dados;
  const todos = dados.itens;
  const COMPRADORES = dados.compradores;
  const [aba, setAba] = useState(0);
  const [comprador, setComprador] = useState('TODOS');
  const [familia, setFamilia] = useState<string | null>(null);
  const [faixa, setFaixa] = useState(0);
  const [sentido, setSentido] = useState<'up' | 'down'>('up');
  // "Todos" não inclui a Sharlene nem os itens sem comprador (regra do artefato): eles têm filtro próprio.
  const noTodos = (c: string) => c !== SEM_COMPRADOR && !FORA_DO_TODOS.includes(c);
  const itens = useMemo(() => (comprador === 'TODOS' ? todos.filter((i) => noTodos(i.comprador)) : todos.filter((i) => i.comprador === comprador)), [todos, comprador]);
  const compradores = comprador === 'TODOS' ? COMPRADORES.filter(noTodos) : [comprador];
  const domingo = (() => {
    const t = new Date(`${hoje}T12:00:00Z`);
    t.setUTCDate(t.getUTCDate() + ((7 - t.getUTCDay()) % 7));
    return t.toISOString().slice(0, 10);
  })();
  const conta = (l: ItemCompras[], f: (i: ItemCompras) => boolean) => l.filter(f).length;

  return (
    <>
      <div className={d.faixaInfo}>
        Posição de {dados.dataEstoque ? dmy(dados.dataEstoque) : '—'}
        {dados.referencia.tipo === 'mes' && !MESES[6].endsWith('*') && <> (fechamento do mês)</>} · {todos.length} grupos (Código Compras)
        {dados.historico && <> · <strong>pendentes, chegadas e custo são os de hoje</strong> (a coleta não guarda o histórico deles)</>}
        {dados.ultimoCadastro && <> · cadastro: {dados.ultimoCadastro.arquivo} ({dmy(dados.ultimoCadastro.em.slice(0, 10))})</>}
        {dados.ultimaColeta && <> · SIG2000 atualizado em {new Date(dados.ultimaColeta).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}</>} · curva ABC calculada pelo valor vendido nos 7 meses
      </div>
      <div className={d.filtros}>
        <SeletorReferencia referencia={dados.referencia} hoje={hoje} opcoes={escolhas} />
        <div className={d.campo}>
          <span className="rotulo">Comprador</span>
          <div className={d.segmentado}>
            {['TODOS', ...COMPRADORES].map((c) => (
              <button key={c} aria-pressed={comprador === c} onClick={() => setComprador(c)}>
                {c === 'TODOS' ? 'Todos' : c}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className={d.abas} role="tablist">
        {ABAS.map((a, i) => (
          <button key={a} className={d.aba} role="tab" aria-selected={aba === i} onClick={() => setAba(i)}>
            {a}
          </button>
        ))}
      </div>

      <div className={d.conteudo}>
        {aba === 0 && (
          <>
            <div className={d.kpis}>
              {POSICOES.map((p) => (
                <div key={p} className={d.kpi} style={{ borderTopColor: COR_POSICAO[p] }}>
                  <div className="rotulo">{p}</div>
                  <div className={d.kpiValor}>{conta(itens, (i) => i.posicao === p)}</div>
                  <div className={d.kpiCtx}>itens</div>
                </div>
              ))}
            </div>
            <div className={d.g2}>
              <Painel titulo="Posição por comprador" sub="nº de itens">
                <Grafico
                  options={opcoes({ empilhado: true })}
                  data={{
                    labels: compradores,
                    datasets: POSICOES.map((p) => ({ label: p, data: compradores.map((c) => conta(itens, (i) => i.comprador === c && i.posicao === p)), backgroundColor: COR_POSICAO[p], maxBarThickness: 48 })),
                  }}
                />
              </Painel>
              <Painel titulo="Estoque por posição" sub="R$ · custo de aquisição">
                <Grafico
                  options={opcoes({ legenda: false })}
                  data={{
                    labels: [...POSICOES],
                    datasets: [{ label: 'Estoque (R$)', data: POSICOES.map((p) => itens.filter((i) => i.posicao === p).reduce((t, i) => t + i.estoqueValor, 0)), backgroundColor: POSICOES.map((p) => COR_POSICAO[p]), maxBarThickness: 48 }],
                  }}
                />
              </Painel>
            </div>
            <Painel titulo="Resumo por comprador">
              <div className={d.tabelaCaixa}>
                <table className={d.tabela}>
                  <thead>
                    <tr>
                      <th>Comprador</th>
                      <th data-num="true">Itens</th>
                      <th data-num="true">Ruptura</th>
                      <th data-num="true">Crítico</th>
                      <th data-num="true">Atenção</th>
                      <th data-num="true">Comprar</th>
                      <th data-num="true">Sem pedido</th>
                      <th data-num="true">Estoque (R$)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compradores.map((c) => {
                      const l = itens.filter((i) => i.comprador === c);
                      return (
                        <tr key={c}>
                          <td>{c}</td>
                          <td data-num="true">{l.length}</td>
                          <td data-num="true">{conta(l, (i) => i.posicao === 'RUPTURA')}</td>
                          <td data-num="true">{conta(l, (i) => i.posicao === 'CRÍTICO')}</td>
                          <td data-num="true">{conta(l, (i) => i.posicao === 'ATENÇÃO')}</td>
                          <td data-num="true">{conta(l, (i) => i.comprar)}</td>
                          <td data-num="true">{conta(l, (i) => i.pendentes === 0)}</td>
                          <td data-num="true">{reais(l.reduce((t, i) => t + i.estoqueValor, 0))}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Painel>
            <div className={d.g2}>
              <Painel titulo="Venda mensal por comprador" sub="unidades · *mês em andamento (até ontem)">
                <Grafico
                  options={opcoes()}
                  data={{
                    labels: MESES,
                    datasets: compradores.map((c, k) => ({
                      label: c,
                      data: MESES.map((_, m) => itens.filter((i) => i.comprador === c).reduce((t, i) => t + i.vendas[m], 0)),
                      backgroundColor: COR_SERIES[COMPRADORES.indexOf(c) % COR_SERIES.length] ?? COR_SERIES[k],
                      maxBarThickness: 18,
                    })),
                  }}
                />
              </Painel>
              <Painel titulo="Unidades vendidas por curva" sub="*mês em andamento">
                <Grafico
                  options={opcoes({ empilhado: true })}
                  data={{
                    labels: MESES,
                    datasets: CURVAS.map((cv, k) => ({ label: `Curva ${cv}`, data: MESES.map((_, m) => itens.filter((i) => i.curva === cv).reduce((t, i) => t + i.vendas[m], 0)), backgroundColor: COR_SERIES[k], maxBarThickness: 40 })),
                  }}
                />
              </Painel>
            </div>
            <Painel titulo="Maiores vendas do último mês fechado" sub="unidades">
              {(() => {
                const top = [...itens].sort((a, b) => b.vendas[5] - a.vendas[5]).slice(0, 10);
                return (
                  <Grafico
                    altura={300}
                    options={opcoes({ horizontal: true, legenda: false })}
                    data={{ labels: top.map((i) => i.descricao), datasets: [{ label: 'Unidades', data: top.map((i) => i.vendas[5]), backgroundColor: COR_SERIES[0], maxBarThickness: 20 }] }}
                  />
                );
              })()}
            </Painel>
          </>
        )}

        {aba === 1 && (
          <>
            <Painel titulo="Resumo por família" sub="clique numa linha para filtrar os itens" acao={familia && <button className={d.botao} onClick={() => setFamilia(null)}>Limpar família</button>}>
              <div className={d.tabelaCaixa}>
                <table className={d.tabela}>
                  <thead>
                    <tr>
                      <th>Família</th>
                      <th data-num="true">Itens</th>
                      {MESES.slice(3).map((m) => (
                        <th key={m} data-num="true">
                          Venda {m}
                        </th>
                      ))}
                      <th data-num="true">Média/dia 3 meses</th>
                      <th data-num="true">Ruptura + crítico</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...new Set(itens.map((i) => i.familia))].sort().map((f) => {
                      const l = itens.filter((i) => i.familia === f);
                      const soma = (m: number) => l.reduce((t, i) => t + i.vendas[m], 0);
                      return (
                        <tr key={f} onClick={() => setFamilia(f)} data-aberta={familia === f || undefined} style={{ cursor: 'pointer' }}>
                          <td>{f}</td>
                          <td data-num="true">{l.length}</td>
                          {[3, 4, 5, 6].map((m) => (
                            <td key={m} data-num="true">
                              {n0(soma(m))}
                            </td>
                          ))}
                          <td data-num="true">{n1((soma(3) + soma(4) + soma(5)) / Math.max(1, dados.diasUteis.media - dados.diasUteis.mesPassados))}</td>
                          <td data-num="true">{conta(l, (i) => i.posicao === 'RUPTURA' || i.posicao === 'CRÍTICO')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Painel>
            <Painel titulo={familia ? `Itens · ${familia}` : 'Todos os itens'}>
              <TabelaItens itens={familia ? itens.filter((i) => i.familia === familia) : itens} />
            </Painel>
          </>
        )}

        {aba === 2 && (
          <>
            <div className={d.g2}>
              <Painel titulo="Itens sem pedido" sub="ruptura, crítico e atenção sem pedido pendente, por comprador">
                <Grafico
                  options={opcoes({ empilhado: true })}
                  data={{
                    labels: compradores,
                    datasets: (['RUPTURA', 'CRÍTICO', 'ATENÇÃO'] as Posicao[]).map((p) => ({
                      label: p,
                      data: compradores.map((c) => conta(itens, (i) => i.comprador === c && i.posicao === p && i.pendentes === 0)),
                      backgroundColor: COR_POSICAO[p],
                      maxBarThickness: 48,
                    })),
                  }}
                />
              </Painel>
              <Painel titulo="Necessidade de compra" sub="Comprar = Sim, por comprador e curva">
                <Grafico
                  options={opcoes({ empilhado: true })}
                  data={{
                    labels: compradores,
                    datasets: CURVAS.map((cv, k) => ({ label: `Curva ${cv}`, data: compradores.map((c) => conta(itens, (i) => i.comprador === c && i.curva === cv && i.comprar)), backgroundColor: COR_SERIES[k], maxBarThickness: 48 })),
                  }}
                />
              </Painel>
            </div>
            <div className={d.g2}>
              <Painel titulo="Dias de estoque" sub="nº de itens · clique numa barra">
                <Grafico
                  options={opcoes({ legenda: false, onClick: setFaixa })}
                  data={{
                    labels: [...FAIXAS.map((f) => f[0]), 'Sem venda'],
                    datasets: [
                      {
                        label: 'Itens',
                        data: [...FAIXAS.map(([, a, b]) => conta(itens, (i) => i.diasEstoque !== null && i.diasEstoque > a && i.diasEstoque <= b)), conta(itens, (i) => i.diasEstoque === null)],
                        backgroundColor: [...FAIXAS, null].map((_, k) => (k === faixa ? COR_SERIES[0] : '#9bb8b0')),
                        maxBarThickness: 48,
                      },
                    ],
                  }}
                />
              </Painel>
              <Painel titulo={`Itens da faixa · ${faixa < FAIXAS.length ? FAIXAS[faixa][0] : 'Sem venda'}`} sub="lista de compra ordenada por curva e dias de estoque + pendentes">
                <TabelaItens
                  colunas={['sugestao']}
                  itens={itens
                    .filter((i) => (faixa < FAIXAS.length ? i.diasEstoque !== null && i.diasEstoque > FAIXAS[faixa][1] && i.diasEstoque <= FAIXAS[faixa][2] : i.diasEstoque === null))
                    .sort((a, b) => a.curva.localeCompare(b.curva) || (a.diasEstoque ?? 0) - (b.diasEstoque ?? 0))}
                />
              </Painel>
            </div>
            <div className={d.g2}>
              <Painel titulo="Previsão de chegada" sub="chegadas previstas · nº de códigos">
                {(() => {
                  const dias = Array.from({ length: 10 }, (_, k) => {
                    const t = new Date(`${hoje}T12:00:00Z`);
                    t.setUTCDate(t.getUTCDate() + k);
                    return t.toISOString().slice(0, 10);
                  });
                  return (
                    <Grafico
                      options={opcoes({ legenda: false })}
                      data={{ labels: dias.map(dm), datasets: [{ label: 'Códigos', data: dias.map((x) => conta(itens, (i) => i.chegada === x)), backgroundColor: COR_POSICAO.EXCESSO, maxBarThickness: 36 }] }}
                    />
                  );
                })()}
              </Painel>
              <Painel
                titulo="Venda atípica"
                sub="mês atual projetado × média dos 6 meses anteriores"
                acao={
                  <div className={d.segmentado}>
                    <button aria-pressed={sentido === 'up'} onClick={() => setSentido('up')}>
                      Para cima
                    </button>
                    <button aria-pressed={sentido === 'down'} onClick={() => setSentido('down')}>
                      Para baixo
                    </button>
                  </div>
                }
              >
                <TabelaItens itens={itens.filter((i) => i.atipica === sentido)} colunas={['atipica']} vazio="Nenhum item com venda atípica." />
              </Painel>
            </div>
            <Painel titulo="Chegadas de hoje até domingo">
              <TabelaItens itens={itens.filter((i) => i.chegada && i.chegada <= domingo).sort((a, b) => (a.chegada ?? '').localeCompare(b.chegada ?? ''))} colunas={['chegada']} />
            </Painel>
          </>
        )}

        {aba === 3 && (
          <>
            <Painel titulo="Excesso de estoque" sub="itens em excesso ordenados por dias de estoque">
              <TabelaItens itens={itens.filter((i) => i.posicao === 'EXCESSO').sort((a, b) => (b.diasEstoque ?? 0) - (a.diasEstoque ?? 0))} />
            </Painel>
            <Painel titulo="Encalhados e estoque antigo" sub="encalhados, sem giro e entrada antiga ordenados por estoque">
              <TabelaItens itens={itens.filter((i) => i.encalhe).sort((a, b) => b.estoque - a.estoque)} colunas={['encalhe']} />
            </Painel>
            <Painel titulo="Sugestão de venda" sub="clientes que mais compraram os itens desta aba · por item e por vendedora">
              <div className={d.vazio}>Entra numa etapa seguinte, com a coleta das vendas por cliente e vendedora (rota gerencial do SIG2000).</div>
            </Painel>
          </>
        )}
      </div>
    </>
  );
}
