'use client';

import { Close, Renew, Search } from '@carbon/icons-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import s from '@/components/comum/pagina.module.css';
import p from '@/components/comum/painel.module.css';
import { chaveEndereco, EMPENHADO, fmtEnderecoWms, OCUPADO, type EnderecoMapa, type MapaPallets as Mapa, type ProdutoEndereco } from '@/lib/estoque/pallets';
import { GALPOES, fmtQtd, ladoDaRua, type Galpao } from '@/lib/estoque/picking';
import e from './estoque.module.css';
import m from './pallets.module.css';

type PosPicking = { rua: number; predio: number; nivel: number; apto: number; codigo: string | null };
type Dados = { mapa: Mapa | null; picking: PosPicking[]; validadeMs: number };

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const inteiro = (n: number) => n.toLocaleString('pt-BR');
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const dois = (n: number) => String(n).padStart(2, '0');
const NOME_ESTADO = ['Vazio', 'Ocupado', 'Empenhado'] as const;
const ESTADO_CSS = ['vazio', 'ocupado', 'empenhado'] as const;

/**
 * Mapa de pallets do Estoque (08/12/2026), no modelo da tela "Mapa de Pallets" do WMS Nexus: indicadores do galpão,
 * ruas com a ocupação, cada prédio com seus níveis e apartamentos coloridos (vazio, ocupado, empenhado), busca de
 * produto e o detalhe do endereço ao clicar. Os dados são a última leitura do WMS guardada no banco; a tela lê o WMS
 * de novo ao abrir, se a leitura tem mais de 1 hora, ou no botão "Atualizar do WMS". As posições do Picking aparecem
 * marcadas no canto do apartamento.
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
  const [achados, setAchados] = useState<ProdutoEndereco[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [aberto, setAberto] = useState<EnderecoMapa | null>(null);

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
        setDados({ mapa: null, picking: [], validadeMs: 0 });
      }
    },
    [atualizarWms],
  );

  useEffect(() => {
    setDados(null);
    setRua(null);
    setPredio('');
    setAchados(null);
    carregar(galpao);
  }, [galpao, carregar]);

  const trocarGalpao = (g: Galpao) => {
    setGalpao(g);
    router.replace(`/estoque/pallets?galpao=${g}`, { scroll: false });
  };

  const resumo = dados?.mapa?.resumo ?? null;
  const ruaAtiva = rua ?? resumo?.ruas[0]?.rua ?? null;

  // Busca de produto no servidor, meio segundo depois de parar de digitar.
  useEffect(() => {
    const t = busca.trim();
    if (t.length < 2) {
      setAchados(null);
      return;
    }
    let vivo = true;
    setBuscando(true);
    const id = setTimeout(async () => {
      try {
        const r = await fetch(`/api/estoque/pallets?galpao=${galpao}&produto=${encodeURIComponent(t)}`, { cache: 'no-store' });
        const j = (await r.json()) as { produtos?: ProdutoEndereco[] };
        if (!vivo) return;
        const l = j.produtos ?? [];
        setAchados(l);
        if (l.length && !l.some((x) => x.rua === ruaAtiva)) setRua(l[0].rua);
      } finally {
        if (vivo) setBuscando(false);
      }
    }, 500);
    return () => {
      vivo = false;
      clearTimeout(id);
    };
    // ruaAtiva fica de fora de propósito: trocar de rua não refaz a busca.
  }, [busca, galpao]);

  const chavesAchadas = useMemo(() => (achados ? new Set(achados.map((x) => chaveEndereco(x.rua, x.predio, x.nivel, x.apto))) : null), [achados]);
  const achadosPorRua = useMemo(() => {
    const n = new Map<number, number>();
    for (const k of chavesAchadas ?? []) {
      const r = Number(k.split('-')[0]);
      n.set(r, (n.get(r) ?? 0) + 1);
    }
    return n;
  }, [chavesAchadas]);
  const picking = useMemo(() => new Map((dados?.picking ?? []).map((x) => [chaveEndereco(x.rua, x.predio, x.nivel, x.apto), x.codigo])), [dados]);

  // Prédios da rua escolhida: prédio → nível (de cima para baixo) → apartamentos.
  const predios = useMemo(() => {
    if (!resumo || ruaAtiva === null) return [];
    const f = predio.trim() ? Number(predio) : null;
    const por = new Map<number, Map<number, EnderecoMapa[]>>();
    for (const x of resumo.mapa) {
      if (x[0] !== ruaAtiva || (f !== null && x[1] !== f)) continue;
      const niveis = por.get(x[1]) ?? new Map<number, EnderecoMapa[]>();
      por.set(x[1], niveis);
      niveis.set(x[2], [...(niveis.get(x[2]) ?? []), x]);
    }
    return [...por.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([n, niveis]) => ({ predio: n, niveis: [...niveis.entries()].sort((a, b) => b[0] - a[0]) }));
  }, [resumo, ruaAtiva, predio]);

  const lidoEm = dados?.mapa?.lidoEm;

  return (
    <main className={s.pagina} style={{ maxWidth: 1600 }}>
      <div className={e.cabecalho}>
        <div>
          <h1 className={s.titulo}>Mapa de pallets</h1>
          <p className={s.sub}>
            Ocupação dos endereços no WMS Nexus.{' '}
            {lendoWms ? 'Lendo o WMS…' : lidoEm ? `Leitura de ${quando(lidoEm)}${dados?.mapa?.lidoPor ? ` (${dados.mapa.lidoPor})` : ''}.` : ''}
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

      {!resumo ? (
        <div className={e.vazio}>{dados === null || lendoWms ? 'Lendo o mapa do galpão…' : 'Sem leitura do WMS para este galpão.'}</div>
      ) : (
        <>
          <div className={m.indicadores}>
            <Indicador rotulo="Endereços" valor={inteiro(resumo.enderecos)} />
            <Indicador rotulo="Ocupados" valor={inteiro(resumo.ocupados)} />
            <Indicador rotulo="Vagos" valor={inteiro(resumo.vagos)} />
            <Indicador rotulo="Ocupação" valor={`${pct(resumo.ocupados, resumo.enderecos)}%`} />
            <Indicador rotulo="SKUs" valor={inteiro(resumo.skus)} />
            <Indicador rotulo="Saldo total" valor={fmtQtd(resumo.saldo)} />
          </div>

          <div className={m.corpo}>
            <nav className={m.ruas} aria-label="Ruas">
              <span className="rotulo">Ruas</span>
              {resumo.ruas.map((r) => (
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
                <span className={m.achados}>
                  {buscando ? 'Buscando…' : achados ? `${inteiro(chavesAchadas?.size ?? 0)} endereço(s) com o produto` : ''}
                </span>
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
                          {aptos.map((x) => {
                            const k = chaveEndereco(x[0], x[1], x[2], x[3]);
                            return (
                              <button
                                key={k}
                                type="button"
                                className={m.apto}
                                data-estado={ESTADO_CSS[x[4]]}
                                data-picking={picking.has(k) || undefined}
                                data-apagado={(chavesAchadas && !chavesAchadas.has(k)) || undefined}
                                title={`${fmtEnderecoWms(galpao, x[0], x[1], x[2], x[3])} · ${NOME_ESTADO[x[4]]}${x[5] ? ` · ${x[5]} produto(s)` : ''}${picking.has(k) ? ' · picking' : ''}`}
                                onClick={() => setAberto(x)}
                              >
                                {dois(x[3])}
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
                  Ocupado (com saldo)
                </span>
                <span className={m.legendaItem} data-estado="empenhado">
                  Empenhado (saldo reservado)
                </span>
                <span className={m.legendaItem} data-estado="vazio">
                  Vazio
                </span>
                <span className={m.legendaItem} data-picking>
                  Posição de picking
                </span>
                <span className={m.legendaDica}>Clique no apartamento para ver os produtos.</span>
              </div>
            </section>

            <aside className={m.lateral}>
              <div className={m.bloco}>
                <div className={m.ocupacao}>
                  <span>Ocupação</span>
                  <strong>{pct(resumo.ocupados, resumo.enderecos)}%</strong>
                </div>
                <span className={m.barra} data-grossa>
                  <span style={{ width: `${pct(resumo.ocupados, resumo.enderecos)}%` }} />
                </span>
                <dl className={m.resumo}>
                  <dt>Endereços</dt>
                  <dd>{inteiro(resumo.enderecos)}</dd>
                  <dt>Ocupados</dt>
                  <dd>{inteiro(resumo.ocupados)}</dd>
                  <dt>Empenhados</dt>
                  <dd>{inteiro(resumo.empenhados)}</dd>
                  <dt>Vagos</dt>
                  <dd>{inteiro(resumo.vagos)}</dd>
                  <dt>SKUs</dt>
                  <dd>{inteiro(resumo.skus)}</dd>
                  <dt>Saldo total</dt>
                  <dd>{fmtQtd(resumo.saldo)}</dd>
                </dl>
              </div>
              <div className={m.bloco}>
                <span className="rotulo">Produtos com mais saldo</span>
                <ol className={m.top}>
                  {resumo.top.map((t) => (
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
            </aside>
          </div>
        </>
      )}

      {aberto && <PopupEndereco galpao={galpao} x={aberto} pickingCodigo={picking.get(chaveEndereco(aberto[0], aberto[1], aberto[2], aberto[3]))} onFechar={() => setAberto(null)} />}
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

/** Produtos do endereço (última leitura do WMS) e a posição do Picking, se houver. */
function PopupEndereco({ galpao, x, pickingCodigo, onFechar }: { galpao: Galpao; x: EnderecoMapa; pickingCodigo: string | null | undefined; onFechar: () => void }) {
  const [produtos, setProdutos] = useState<ProdutoEndereco[] | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    let vivo = true;
    fetch(`/api/estoque/pallets?galpao=${galpao}&endereco=${x[0]}-${x[1]}-${x[2]}-${x[3]}`, { cache: 'no-store' })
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
  }, [galpao, x, onFechar]);
  const noPicking = pickingCodigo !== undefined;
  const divergente = noPicking && produtos !== null && (pickingCodigo ? !produtos.some((y) => y.codigo === pickingCodigo) : produtos.length > 0);
  return (
    <div className={e.modalFundo} onMouseDown={(ev) => ev.target === ev.currentTarget && onFechar()}>
      <div className={`${e.modal} ${m.modalEndereco}`} role="dialog" aria-modal="true" aria-labelledby="titulo-apto">
        <h2 id="titulo-apto">
          {fmtEnderecoWms(galpao, x[0], x[1], x[2], x[3])} · {NOME_ESTADO[x[4]]}
        </h2>
        <p>
          Rua {dois(x[0])} · prédio {dois(x[1])} (lado {ladoDaRua(x[1]).toLowerCase()}) · nível {dois(x[2])} · apartamento {dois(x[3])}
          {noPicking && ` · posição de picking: ${pickingCodigo ?? 'disponível'}`}
        </p>
        {divergente && (
          <div className={e.produto} data-estado="erro">
            {pickingCodigo
              ? `O Picking diz ${pickingCodigo} neste endereço, mas o WMS não tem esse produto aqui.`
              : 'O Picking diz que este endereço está disponível, mas o WMS tem produto aqui.'}
          </div>
        )}
        {erro && <div className={p.erro}>{erro}</div>}
        {produtos === null && !erro && <div className={e.vazio}>Lendo o endereço…</div>}
        {produtos !== null && produtos.length === 0 && <div className={e.vazio}>Endereço vazio no WMS.</div>}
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
