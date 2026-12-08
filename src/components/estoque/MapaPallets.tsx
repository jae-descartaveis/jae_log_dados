'use client';

import { Close, Renew, Search } from '@carbon/icons-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import s from '@/components/comum/pagina.module.css';
import p from '@/components/comum/painel.module.css';
import { chaveEndereco, fmtEnderecoWms, OCUPADO, VAZIO, type EstadoEndereco, type MapaPallets as Mapa, type ProdutoEndereco } from '@/lib/estoque/pallets';
import { GALPOES, fmtQtd, ladoDaRua, type Galpao } from '@/lib/estoque/picking';
import e from './estoque.module.css';
import m from './pallets.module.css';

type PosPicking = { rua: number; predio: number; nivel: number; apto: number; codigo: string | null; descricao: string | null };
type PosPorta = PosPicking & { status: string | null; lastro: number | null; altura: number | null; plt: number | null };
type Dados = { mapa: Mapa | null; picking: PosPicking[]; portaPalete: PosPorta[]; validadeMs: number };

/** O que a planilha diz de um endereço: posição do Picking ou do Porta-palete. */
type Planilha = { origem: 'picking' | 'porta'; codigo: string | null; descricao: string | null; status?: string | null; lastro?: number | null; altura?: number | null; plt?: number | null };
type Celula = { r: number; p: number; n: number; a: number; estado: EstadoEndereco; fonte: 'planilha' | 'wms'; produtosWms: number; noWms: boolean; planilha: Planilha[] };

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const inteiro = (n: number) => n.toLocaleString('pt-BR');
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const dois = (n: number) => String(n).padStart(2, '0');
const NOME_ESTADO = ['Vazio', 'Ocupado', 'Empenhado'] as const;
const ESTADO_CSS = ['vazio', 'ocupado', 'empenhado'] as const;

/**
 * Mapa de pallets do Estoque (08/12/2026), no modelo da tela "Mapa de Pallets" do WMS Nexus. A base consolidada é a
 * planilha do galpão: a estrutura (todos os endereços) vem do WMS e, onde a planilha tem dado (Picking nos três
 * galpões; PORTA PALETE no GP 85), vale a planilha. Os demais endereços mostram o WMS, hachurados ("do WMS").
 * Indicadores, ruas e prédios contam o mapa assim combinado; saldo e empenho só existem no WMS.
 * A tela lê o WMS de novo ao abrir, se a leitura tem mais de 1 hora, ou no botão "Atualizar do WMS".
 */
export function MapaPallets({ galpaoInicial }: { galpaoInicial: Galpao }) {
  const router = useRouter();
  const [galpao, setGalpao] = useState<Galpao>(galpaoInicial);
  const [dados, setDados] = useState<Dados | null>(null);
  const [lendoWms, setLendoWms] = useState(false);
  const [erro, setErro] = useState('');
  const [rua, setRua] = useState<number | null>(null);
  const [predio, setPredio] = useState('');
  const [busca, setBusca] = useState('');
  const [achadosWms, setAchadosWms] = useState<ProdutoEndereco[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [aberta, setAberta] = useState<Celula | null>(null);

  const atualizarWms = useCallback(async (g: Galpao) => {
    setLendoWms(true);
    setErro('');
    try {
      const r = await fetch(`/api/estoque/pallets?galpao=${g}`, { method: 'POST' });
      const j = (await r.json()) as { mapa?: Mapa; erro?: string };
      if (!r.ok || !j.mapa) throw new Error(j.erro ?? 'Erro ao ler o WMS.');
      setDados((d) => (d ? { ...d, mapa: j.mapa! } : d));
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Erro ao ler o WMS.');
    } finally {
      setLendoWms(false);
    }
  }, []);

  const carregar = useCallback(
    async (g: Galpao) => {
      setErro('');
      try {
        const r = await fetch(`/api/estoque/pallets?galpao=${g}`, { cache: 'no-store' });
        const j = (await r.json()) as Dados & { erro?: string };
        if (!r.ok) throw new Error(j.erro ?? 'Erro ao ler o mapa.');
        setDados(j);
        // Sem leitura ou leitura velha: lê o WMS agora (a tela mostra a anterior enquanto isso).
        if (!j.mapa || Date.now() - new Date(j.mapa.lidoEm).getTime() > j.validadeMs) atualizarWms(g);
      } catch (x) {
        setErro(x instanceof Error ? x.message : 'Erro ao ler o mapa.');
        setDados({ mapa: null, picking: [], portaPalete: [], validadeMs: 0 });
      }
    },
    [atualizarWms],
  );

  useEffect(() => {
    setDados(null);
    setRua(null);
    setPredio('');
    setAchadosWms(null);
    carregar(galpao);
  }, [galpao, carregar]);

  const trocarGalpao = (g: Galpao) => {
    setGalpao(g);
    router.replace(`/estoque/pallets?galpao=${g}`, { scroll: false });
  };

  // Mapa combinado: estrutura do WMS + planilha por cima.
  const celulas = useMemo(() => {
    const mapa = new Map<string, Celula>();
    for (const x of dados?.mapa?.resumo.mapa ?? []) mapa.set(chaveEndereco(x[0], x[1], x[2], x[3]), { r: x[0], p: x[1], n: x[2], a: x[3], estado: x[4], fonte: 'wms', produtosWms: x[5], noWms: true, planilha: [] });
    const porCima = (x: PosPicking, pl: Planilha) => {
      const k = chaveEndereco(x.rua, x.predio, x.nivel, x.apto);
      const c = mapa.get(k) ?? { r: x.rua, p: x.predio, n: x.nivel, a: x.apto, estado: VAZIO, fonte: 'planilha', produtosWms: 0, noWms: false, planilha: [] };
      c.fonte = 'planilha';
      c.planilha.push(pl);
      c.estado = c.planilha.some((y) => y.codigo || y.status === 'OCUPADO') ? OCUPADO : VAZIO;
      mapa.set(k, c);
    };
    for (const x of dados?.picking ?? []) porCima(x, { origem: 'picking', codigo: x.codigo, descricao: x.descricao });
    for (const x of dados?.portaPalete ?? []) porCima(x, { origem: 'porta', codigo: x.codigo, descricao: x.descricao, status: x.status, lastro: x.lastro, altura: x.altura, plt: x.plt });
    return mapa;
  }, [dados]);

  const lista = useMemo(() => [...celulas.values()].sort((x, y) => x.r - y.r || x.p - y.p || x.n - y.n || x.a - y.a), [celulas]);
  const resumoWms = dados?.mapa?.resumo ?? null;
  const ind = useMemo(() => {
    const ocupados = lista.filter((c) => c.estado !== VAZIO).length;
    const ruas = new Map<number, { rua: number; total: number; ocupados: number }>();
    for (const c of lista) {
      const x = ruas.get(c.r) ?? { rua: c.r, total: 0, ocupados: 0 };
      x.total++;
      if (c.estado !== VAZIO) x.ocupados++;
      ruas.set(c.r, x);
    }
    return {
      enderecos: lista.length,
      ocupados,
      vagos: lista.length - ocupados,
      daPlanilha: lista.filter((c) => c.fonte === 'planilha').length,
      foraDoWms: lista.filter((c) => !c.noWms).length,
      ruas: [...ruas.values()].sort((a, b) => a.rua - b.rua),
    };
  }, [lista]);
  const ruaAtiva = rua ?? ind.ruas[0]?.rua ?? null;

  // Busca: na planilha (no navegador) e no WMS (no servidor, para os endereços sem dado da planilha).
  useEffect(() => {
    const t = busca.trim();
    if (t.length < 2) {
      setAchadosWms(null);
      return;
    }
    let vivo = true;
    setBuscando(true);
    const id = setTimeout(async () => {
      try {
        const r = await fetch(`/api/estoque/pallets?galpao=${galpao}&produto=${encodeURIComponent(t)}`, { cache: 'no-store' });
        const j = (await r.json()) as { produtos?: ProdutoEndereco[] };
        if (vivo) setAchadosWms(j.produtos ?? []);
      } finally {
        if (vivo) setBuscando(false);
      }
    }, 500);
    return () => {
      vivo = false;
      clearTimeout(id);
    };
  }, [busca, galpao]);

  const achados = useMemo(() => {
    const t = busca.trim().toUpperCase();
    if (t.length < 2) return null;
    const wms = new Set((achadosWms ?? []).map((x) => chaveEndereco(x.rua, x.predio, x.nivel, x.apto)));
    const set = new Set<string>();
    for (const c of lista) {
      const k = chaveEndereco(c.r, c.p, c.n, c.a);
      if (c.fonte === 'planilha' ? c.planilha.some((y) => (y.codigo ?? '').includes(t) || (y.descricao ?? '').toUpperCase().includes(t)) : wms.has(k)) set.add(k);
    }
    return set;
  }, [busca, achadosWms, lista]);
  const achadosPorRua = useMemo(() => {
    const n = new Map<number, number>();
    for (const k of achados ?? []) {
      const r = Number(k.split('-')[0]);
      n.set(r, (n.get(r) ?? 0) + 1);
    }
    return n;
  }, [achados]);
  // Achou e a rua aberta não tem o produto: abre a primeira rua que tem.
  useEffect(() => {
    if (achados?.size && ruaAtiva !== null && !achadosPorRua.has(ruaAtiva)) setRua(Number([...achados][0].split('-')[0]));
  }, [achados, achadosPorRua, ruaAtiva]);

  // Prédios da rua escolhida: prédio → nível (de cima para baixo) → apartamentos.
  const predios = useMemo(() => {
    if (ruaAtiva === null) return [];
    const f = predio.trim() ? Number(predio) : null;
    const por = new Map<number, Map<number, Celula[]>>();
    for (const c of lista) {
      if (c.r !== ruaAtiva || (f !== null && c.p !== f)) continue;
      const niveis = por.get(c.p) ?? new Map<number, Celula[]>();
      por.set(c.p, niveis);
      niveis.set(c.n, [...(niveis.get(c.n) ?? []), c]);
    }
    return [...por.entries()].sort((a, b) => a[0] - b[0]).map(([n, niveis]) => ({ predio: n, niveis: [...niveis.entries()].sort((a, b) => b[0] - a[0]) }));
  }, [lista, ruaAtiva, predio]);

  const lidoEm = dados?.mapa?.lidoEm;

  return (
    <main className={s.pagina} style={{ maxWidth: 1600 }}>
      <div className={e.cabecalho}>
        <div>
          <h1 className={s.titulo}>Mapa de pallets</h1>
          <p className={s.sub}>
            Planilha do galpão (Picking e Porta-palete) sobre a estrutura do WMS Nexus; onde a planilha não tem dado, vale o WMS.{' '}
            {lendoWms ? 'Lendo o WMS…' : lidoEm ? `WMS lido em ${quando(lidoEm)}${dados?.mapa?.lidoPor ? ` (${dados.mapa.lidoPor})` : ''}.` : ''}
          </p>
        </div>
        <button className={p.botao} onClick={() => atualizarWms(galpao)} disabled={lendoWms || !dados}>
          <Renew size={16} /> {lendoWms ? 'Lendo o WMS…' : 'Atualizar do WMS'}
        </button>
      </div>

      <div className={e.abas} role="tablist" aria-label="Galpões">
        {GALPOES.map((g) => (
          <button key={g} type="button" role="tab" className={e.aba} aria-selected={g === galpao} onClick={() => trocarGalpao(g)}>
            GP {g}
          </button>
        ))}
      </div>

      {erro && <div className={p.erro}>{erro}</div>}

      {!lista.length ? (
        <div className={e.vazio}>{dados === null || lendoWms ? 'Lendo o mapa do galpão…' : 'Sem leitura do WMS para este galpão.'}</div>
      ) : (
        <>
          <div className={m.indicadores}>
            <Indicador rotulo="Endereços" valor={inteiro(ind.enderecos)} />
            <Indicador rotulo="Ocupados" valor={inteiro(ind.ocupados)} />
            <Indicador rotulo="Vagos" valor={inteiro(ind.vagos)} />
            <Indicador rotulo="Ocupação" valor={`${pct(ind.ocupados, ind.enderecos)}%`} />
            <Indicador rotulo="Da planilha" valor={inteiro(ind.daPlanilha)} />
            <Indicador rotulo="Saldo no WMS" valor={resumoWms ? fmtQtd(resumoWms.saldo) : '—'} />
          </div>

          <div className={m.corpo}>
            <nav className={m.ruas} aria-label="Ruas">
              <span className="rotulo">Ruas</span>
              {ind.ruas.map((r) => (
                <button key={r.rua} type="button" className={m.rua} aria-pressed={r.rua === ruaAtiva} onClick={() => setRua(r.rua)}>
                  <span className={m.ruaNome}>
                    Rua {dois(r.rua)}
                    {achadosPorRua.get(r.rua) ? <span className={m.ruaAchados}>{achadosPorRua.get(r.rua)}</span> : null}
                  </span>
                  <span className={m.ruaConta}>
                    {inteiro(r.ocupados)} ocupados / {inteiro(r.total)}
                  </span>
                  <span className={m.barra}>
                    <span style={{ width: `${pct(r.ocupados, r.total)}%` }} />
                  </span>
                </button>
              ))}
            </nav>

            <section className={m.centro}>
              <div className={m.ferramentas}>
                <label className={m.campoBusca}>
                  <Search size={16} />
                  <input value={busca} onChange={(x) => setBusca(x.target.value)} placeholder="Buscar produto (código ou descrição)" aria-label="Buscar produto" />
                </label>
                <label className={m.campoPredio}>
                  <span className="rotulo">Prédio</span>
                  <input inputMode="numeric" value={predio} onChange={(x) => setPredio(x.target.value.replace(/\D/g, '').slice(0, 3))} aria-label="Prédio" />
                </label>
                <span className={m.achados}>{buscando ? 'Buscando…' : achados ? `${inteiro(achados.size)} endereço(s) com o produto` : ''}</span>
              </div>
              <div className={m.predios}>
                {predios.map((pr) => (
                  <div key={pr.predio} className={m.predio}>
                    <div className={m.predioCab}>
                      <strong>Prédio {dois(pr.predio)}</strong> Rua {dois(ruaAtiva!)} · {ladoDaRua(pr.predio).toLowerCase()}
                    </div>
                    {pr.niveis.map(([nivel, aptos]) => (
                      <div key={nivel} className={m.nivel}>
                        <span className={m.nivelNome}>Nível {dois(nivel)}</span>
                        <div className={m.aptos}>
                          {aptos.map((c) => {
                            const k = chaveEndereco(c.r, c.p, c.n, c.a);
                            const pl = c.planilha.map((y) => y.codigo ?? (y.origem === 'picking' ? 'disponível' : (y.status?.toLowerCase() ?? 'vazio'))).join(', ');
                            return (
                              <button
                                key={k}
                                type="button"
                                className={m.apto}
                                data-estado={ESTADO_CSS[c.estado]}
                                data-fonte={c.fonte}
                                data-picking={c.planilha.some((y) => y.origem === 'picking') || undefined}
                                data-apagado={(achados && !achados.has(k)) || undefined}
                                title={`${fmtEnderecoWms(galpao, c.r, c.p, c.n, c.a)} · ${NOME_ESTADO[c.estado]} · ${c.fonte === 'planilha' ? `planilha: ${pl}` : `do WMS${c.produtosWms ? `, ${c.produtosWms} produto(s)` : ''}`}${c.noWms ? '' : ' · fora do WMS'}`}
                                onClick={() => setAberta(c)}
                              >
                                {dois(c.a)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
                {!predios.length && <div className={e.vazio}>Nenhum prédio com esse filtro.</div>}
              </div>
              <div className={m.legenda}>
                <span className={m.legendaItem} data-estado="ocupado">
                  Ocupado
                </span>
                <span className={m.legendaItem} data-estado="empenhado">
                  Empenhado (WMS)
                </span>
                <span className={m.legendaItem} data-estado="vazio">
                  Vazio
                </span>
                <span className={m.legendaItem} data-estado="ocupado" data-fonte="wms">
                  Do WMS (sem dado na planilha)
                </span>
                <span className={m.legendaItem} data-picking>
                  Posição de picking
                </span>
                <span className={m.legendaDica}>Clique no apartamento para ver a planilha e o WMS.</span>
              </div>
            </section>

            <aside className={m.lateral}>
              <div className={m.bloco}>
                <div className={m.ocupacao}>
                  <span>Ocupação</span>
                  <strong>{pct(ind.ocupados, ind.enderecos)}%</strong>
                </div>
                <span className={m.barra} data-grossa>
                  <span style={{ width: `${pct(ind.ocupados, ind.enderecos)}%` }} />
                </span>
                <dl className={m.resumo}>
                  <dt>Endereços</dt>
                  <dd>{inteiro(ind.enderecos)}</dd>
                  <dt>Ocupados</dt>
                  <dd>{inteiro(ind.ocupados)}</dd>
                  <dt>Vagos</dt>
                  <dd>{inteiro(ind.vagos)}</dd>
                  <dt>Da planilha</dt>
                  <dd>{inteiro(ind.daPlanilha)}</dd>
                  <dt>Só do WMS</dt>
                  <dd>{inteiro(ind.enderecos - ind.daPlanilha)}</dd>
                  <dt>Planilha fora do WMS</dt>
                  <dd>{inteiro(ind.foraDoWms)}</dd>
                  <dt>Empenhados (WMS)</dt>
                  <dd>{resumoWms ? inteiro(resumoWms.empenhados) : '—'}</dd>
                </dl>
              </div>
              {resumoWms && (
                <div className={m.bloco}>
                  <span className="rotulo">Produtos com mais saldo no WMS</span>
                  <ol className={m.top}>
                    {resumoWms.top.map((t) => (
                      <li key={t.codigo}>
                        <button type="button" onClick={() => setBusca(t.codigo)} title={`${t.codigo} ${t.descricao}`}>
                          <span className={m.topNome}>{t.descricao || t.codigo}</span>
                          <span className={m.topQtd}>
                            {fmtQtd(t.saldo)} {t.um}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </aside>
          </div>
        </>
      )}

      {aberta && <PopupEndereco galpao={galpao} c={aberta} onFechar={() => setAberta(null)} />}
    </main>
  );
}

function Indicador({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className={m.indicador}>
      <span className="rotulo">{rotulo}</span>
      <strong>{valor}</strong>
    </div>
  );
}

/** Endereço: o que diz a planilha (base consolidada) e o que diz o WMS (última leitura). */
function PopupEndereco({ galpao, c, onFechar }: { galpao: Galpao; c: Celula; onFechar: () => void }) {
  const [produtos, setProdutos] = useState<ProdutoEndereco[] | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    let vivo = true;
    fetch(`/api/estoque/pallets?galpao=${galpao}&endereco=${c.r}-${c.p}-${c.n}-${c.a}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: { produtos?: ProdutoEndereco[]; erro?: string }) => {
        if (!vivo) return;
        if (j.produtos) setProdutos(j.produtos);
        else setErro(j.erro ?? 'Erro ao ler o endereço.');
      })
      .catch(() => vivo && setErro('Erro ao ler o endereço.'));
    const tecla = (ev: KeyboardEvent) => ev.key === 'Escape' && onFechar();
    window.addEventListener('keydown', tecla);
    return () => {
      vivo = false;
      window.removeEventListener('keydown', tecla);
    };
  }, [galpao, c, onFechar]);
  const codigosPlanilha = c.planilha.map((y) => y.codigo).filter((x): x is string => !!x);
  const divergente =
    c.fonte === 'planilha' && produtos !== null && (codigosPlanilha.length ? codigosPlanilha.some((cod) => !produtos.some((y) => y.codigo === cod)) : produtos.length > 0);
  return (
    <div className={e.modalFundo} onMouseDown={(ev) => ev.target === ev.currentTarget && onFechar()}>
      <div className={`${e.modal} ${m.modalEndereco}`} role="dialog" aria-modal="true" aria-labelledby="titulo-apto">
        <h2 id="titulo-apto">
          {fmtEnderecoWms(galpao, c.r, c.p, c.n, c.a)} · {NOME_ESTADO[c.estado]}
        </h2>
        <p>
          Rua {dois(c.r)} · prédio {dois(c.p)} (lado {ladoDaRua(c.p).toLowerCase()}) · nível {dois(c.n)} · apartamento {dois(c.a)}
          {!c.noWms && ' · endereço não cadastrado no WMS'}
        </p>

        <span className="rotulo">Planilha (base consolidada)</span>
        {c.planilha.length === 0 ? (
          <div className={e.vazio}>A planilha não tem este endereço; o mapa mostra o WMS.</div>
        ) : (
          <div className={m.tabelaCaixa}>
            <table className={e.tabela}>
              <thead>
                <tr>
                  <th>Aba</th>
                  <th>Código</th>
                  <th>Descrição</th>
                  <th>Status</th>
                  <th data-num>Lastro</th>
                  <th data-num>Altura</th>
                  <th data-num>PLT</th>
                </tr>
              </thead>
              <tbody>
                {c.planilha.map((y, i) => (
                  <tr key={i}>
                    <td>{y.origem === 'picking' ? 'PICKING' : 'PORTA PALETE'}</td>
                    <td className={e.mono}>{y.codigo ?? ''}</td>
                    <td className={e.descricao} title={y.descricao ?? ''}>
                      {y.descricao ?? ''}
                    </td>
                    <td>{y.origem === 'picking' ? (y.codigo ? 'OCUPADO' : 'DISPONÍVEL') : (y.status ?? '')}</td>
                    <td data-num>{y.lastro ?? ''}</td>
                    <td data-num>{y.altura ?? ''}</td>
                    <td data-num>{y.plt ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <span className="rotulo">WMS (última leitura)</span>
        {divergente && (
          <div className={e.produto} data-estado="erro">
            {codigosPlanilha.length ? 'O WMS não tem aqui o produto que a planilha diz.' : 'A planilha diz vazio, mas o WMS tem produto aqui.'} Veja a aba Divergências.
          </div>
        )}
        {erro && <div className={p.erro}>{erro}</div>}
        {produtos === null && !erro && <div className={e.vazio}>Lendo o endereço…</div>}
        {produtos !== null && produtos.length === 0 && <div className={e.vazio}>{c.noWms ? 'Endereço vazio no WMS.' : 'Endereço não cadastrado no WMS.'}</div>}
        {produtos !== null && produtos.length > 0 && (
          <div className={m.tabelaCaixa}>
            <table className={e.tabela}>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Descrição</th>
                  <th>UM</th>
                  <th data-num>Saldo</th>
                  <th data-num>Empenho</th>
                  <th data-num>Prior.</th>
                </tr>
              </thead>
              <tbody>
                {produtos.map((y) => (
                  <tr key={y.codigo}>
                    <td className={e.mono}>{y.codigo}</td>
                    <td className={e.descricao} title={y.descricao}>
                      {y.descricao}
                    </td>
                    <td>{y.um}</td>
                    <td data-num>{fmtQtd(y.saldo)}</td>
                    <td data-num>{y.empenho ? fmtQtd(y.empenho) : ''}</td>
                    <td data-num>{y.priorizacao}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className={e.modalAcoes}>
          <button type="button" className={p.botao} onClick={onFechar} autoFocus>
            <Close size={16} /> Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
