'use client';

import { Close, Edit, Renew } from '@carbon/icons-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import s from '@/components/comum/pagina.module.css';
import p from '@/components/comum/painel.module.css';
import { CATEGORIAS, COR_CATEGORIA, fmtDias, fmtEnd, fmtMedia, type Categoria, type DetalheProduto, type ItemConsulta } from '@/lib/estoque/consolidado';
import { GALPOES, fmtDataIso, fmtQtd, normalizarCodigo } from '@/lib/estoque/picking';
import e from './estoque.module.css';
import { PopupCapacidade } from './ParametrosPicking';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const moeda = (v: number | null) => (v === null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const LIMITE = 300;

/**
 * Consulta do Estoque (09/12/2026): todos os produtos com saldo no SIG, no WMS ou com endereço de picking, em uma
 * busca direta (código, descrição ou endereço), com o saldo do SIG ao lado do WMS (picking e aéreo). Clicar abre o
 * detalhe: SIG2000 (ao vivo, ou a última coleta), cadastro do Compras, giro, pedidos em aberto, posições de picking e
 * todos os endereços do WMS. É a junção dos dois sistemas; nada é gravado.
 */
export function Consulta({ codigoInicial, podeEditar }: { codigoInicial: string | null; podeEditar: boolean }) {
  const router = useRouter();
  const [itens, setItens] = useState<ItemConsulta[] | null>(null);
  const [lidoEm, setLidoEm] = useState<Record<string, string>>({});
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(false);
  const [busca, setBusca] = useState(codigoInicial ?? '');
  const [onde, setOnde] = useState<'' | 'picking' | 'aereo' | 'semWms' | 'diferenca'>('');
  const [categoria, setCategoria] = useState<'' | Categoria>('');
  const [aberto, setAberto] = useState<string | null>(codigoInicial);

  const carregar = useCallback(async (atualizar = false) => {
    setErro('');
    setLendo(true);
    try {
      const r = await fetch(`/api/estoque/consulta${atualizar ? '?atualizar=1' : ''}`, { cache: 'no-store' });
      const j = (await r.json()) as { itens?: ItemConsulta[]; lidoEm?: Record<string, string>; erro?: string };
      if (!r.ok || !j.itens) throw new Error(j.erro ?? 'Erro ao ler os produtos.');
      setItens(j.itens);
      setLidoEm(j.lidoEm ?? {});
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Erro ao ler os produtos.');
    } finally {
      setLendo(false);
    }
  }, []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  const abrir = (codigo: string | null) => {
    setAberto(codigo);
    router.replace(codigo ? `/estoque/consulta?codigo=${encodeURIComponent(codigo)}` : '/estoque/consulta', { scroll: false });
  };

  const filtrada = useMemo(() => {
    const t = busca.trim().toUpperCase();
    const codigo = normalizarCodigo(busca);
    return (itens ?? []).filter((x) => {
      if (onde === 'picking' && !x.picking.length) return false;
      if (onde === 'aereo' && x.wmsAereo <= 0) return false;
      if (onde === 'semWms' && (x.wmsPicking + x.wmsAereo > 0 || !(x.estoqueSig ?? 0))) return false;
      if (onde === 'diferenca' && (x.estoqueSig === null || Math.abs(x.estoqueSig - x.wmsPicking - x.wmsAereo) < 0.001)) return false;
      if (categoria && x.categoria !== categoria) return false;
      if (!t) return true;
      return x.codigo.includes(t) || (codigo !== null && x.codigo === codigo) || x.descricao.toUpperCase().includes(t) || x.picking.some((e) => e.includes(t));
    });
  }, [itens, busca, onde, categoria]);

  const leituras = GALPOES.filter((g) => lidoEm[g]).map((g) => `GP ${g} ${quando(lidoEm[g])}`);

  return (
    <main className={s.pagina} style={{ maxWidth: 1500 }}>
      <div className={e.cabecalho}>
        <div>
          <h1 className={s.titulo}>Consulta</h1>
          <p className={s.sub}>
            Todos os produtos com saldo no SIG2000, no WMS ou com endereço de picking: o saldo do SIG ao lado do WMS (picking e aéreo). Clique na linha para ver os
            detalhes. WMS da última leitura{leituras.length ? ` (${leituras.join(' · ')})` : ''}; SIG da última coleta (o detalhe consulta o SIG na hora).
          </p>
        </div>
        <button className={p.botao} onClick={() => carregar(true)} disabled={lendo}>
          <Renew size={16} /> {lendo ? 'Lendo…' : 'Recarregar'}
        </button>
      </div>

      <div className={e.filtros}>
        <label>
          <span className="rotulo">Buscar</span>
          <input
            value={busca}
            onChange={(x) => setBusca(x.target.value)}
            placeholder="Código, descrição ou endereço de picking"
            aria-label="Buscar"
            autoFocus={!codigoInicial}
            style={{ width: 320 }}
          />
        </label>
        <label>
          <span className="rotulo">Mostrar</span>
          <select value={onde} onChange={(x) => setOnde(x.target.value as typeof onde)} aria-label="Mostrar">
            <option value="">Todos</option>
            <option value="picking">Com endereço de picking</option>
            <option value="aereo">Com saldo no aéreo</option>
            <option value="semWms">Com saldo no SIG e nada no WMS</option>
            <option value="diferenca">SIG diferente do WMS</option>
          </select>
        </label>
        <label>
          <span className="rotulo">Dias de estoque</span>
          <select value={categoria} onChange={(x) => setCategoria(x.target.value as typeof categoria)} aria-label="Dias de estoque">
            <option value="">Todas</option>
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        {itens && (
          <span className={e.contagem}>
            {filtrada.length === itens.length ? `${itens.length} produtos` : `${filtrada.length} de ${itens.length} produtos`}
          </span>
        )}
      </div>

      {erro && <div className={p.erro}>{erro}</div>}

      <div className={e.tabelaCaixa}>
        <table className={e.tabela}>
          <thead>
            <tr>
              <th>Código</th>
              <th>Descrição</th>
              <th data-num>Estoque SIG</th>
              <th data-num>WMS picking</th>
              <th data-num>WMS aéreo</th>
              <th data-num>SIG − WMS</th>
              <th>Picking</th>
              <th>Curva</th>
              <th data-num>Média/dia</th>
              <th data-num>Dias</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {filtrada.slice(0, LIMITE).map((x) => {
              const dif = x.estoqueSig === null ? null : x.estoqueSig - x.wmsPicking - x.wmsAereo;
              return (
                <tr key={x.codigo} className={e.linhaClicavel} onClick={() => abrir(x.codigo)} aria-selected={aberto === x.codigo}>
                  <td className={e.mono}>{x.codigo}</td>
                  <td className={e.descricao} title={x.descricao}>
                    {x.descricao}
                  </td>
                  <td data-num>
                    {fmtQtd(x.estoqueSig)}
                    {x.unidade ? ` ${x.unidade}` : ''}
                  </td>
                  <td data-num>{x.wmsPicking ? fmtQtd(x.wmsPicking) : ''}</td>
                  <td data-num>{x.wmsAereo ? `${fmtQtd(x.wmsAereo)} (${x.aereoEnderecos})` : ''}</td>
                  <td data-num>{dif === null || Math.abs(dif) < 0.001 ? '' : fmtQtd(Math.round(dif * 1000) / 1000)}</td>
                  <td className={e.mono}>{x.picking.join(', ')}</td>
                  <td>{x.curva}</td>
                  <td data-num>{fmtMedia(x.media)}</td>
                  <td data-num>{fmtDias(x.dias)}</td>
                  <td>
                    <span className={e.selo} style={{ color: COR_CATEGORIA[x.categoria] }}>
                      {x.categoria}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!itens && !erro && <div className={e.vazio}>Lendo os produtos…</div>}
        {itens && filtrada.length === 0 && <div className={e.vazio}>Nenhum produto com esse filtro.</div>}
        {filtrada.length > LIMITE && <div className={e.vazio}>Mostrando {LIMITE} de {filtrada.length} produtos: refine a busca para ver o resto.</div>}
      </div>

      {aberto && <PainelProduto codigo={aberto} podeEditar={podeEditar} onFechar={() => abrir(null)} />}
    </main>
  );
}

/** Detalhe do produto: SIG2000, Compras, giro, pedidos, Picking e WMS. */
function PainelProduto({ codigo, podeEditar, onFechar }: { codigo: string; podeEditar: boolean; onFechar: () => void }) {
  const [d, setD] = useState<DetalheProduto | null>(null);
  const [erro, setErro] = useState('');
  const [editando, setEditando] = useState(false);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    let vivo = true;
    setD(null);
    setErro('');
    fetch(`/api/estoque/consulta?codigo=${encodeURIComponent(codigo)}`, { cache: 'no-store' })
      .then(async (r) => {
        const j = (await r.json()) as { detalhe?: DetalheProduto; erro?: string };
        if (!vivo) return;
        if (!r.ok || !j.detalhe) setErro(j.erro ?? 'Erro ao ler o produto.');
        else setD(j.detalhe);
      })
      .catch(() => vivo && setErro('Erro ao ler o produto.'));
    return () => {
      vivo = false;
    };
  }, [codigo, versao]);
  useEffect(() => {
    const tecla = (x: KeyboardEvent) => x.key === 'Escape' && !editando && onFechar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onFechar, editando]);

  const sig = d?.sig;
  const totalWms = (d?.wms ?? []).reduce((t, w) => t + w.saldo, 0);
  const porGalpao = GALPOES.map((g) => {
    const l = (d?.wms ?? []).filter((w) => w.galpao === g);
    return { g, picking: l.filter((w) => w.nivel === 0).reduce((t, w) => t + w.saldo, 0), aereo: l.filter((w) => w.nivel > 0).reduce((t, w) => t + w.saldo, 0), n: l.length };
  }).filter((x) => x.n);
  const maxVenda = Math.max(1, ...(d?.giro.vendas ?? []).map((v) => v.quantidade));

  return (
    <div className={p.fundo} onMouseDown={(x) => x.target === x.currentTarget && onFechar()}>
      <aside className={p.painel} style={{ width: 760 }} role="dialog" aria-modal="true" aria-labelledby="titulo-produto">
        <div className={p.cab}>
          <h2 id="titulo-produto">
            <span className={e.mono}>{codigo}</span> {sig?.descricao ?? ''}
          </h2>
          <button className={p.fechar} onClick={onFechar} aria-label="Fechar">
            <Close size={20} />
          </button>
        </div>
        <div className={p.corpo}>
          {erro && <div className={p.erro}>{erro}</div>}
          {!d && !erro && <div className={e.vazio}>Consultando o SIG2000 e o WMS…</div>}
          {d && (
            <>
              <section className={e.secao}>
                <h3>Saldo</h3>
                <dl className={e.ficha}>
                  <dt>Estoque SIG (AMC)</dt>
                  <dd className={e.mono}>
                    {fmtQtd(sig?.estoque ?? null)} {sig?.unidade ?? ''}
                  </dd>
                  <dt>Total no WMS</dt>
                  <dd className={e.mono}>{fmtQtd(totalWms)}</dd>
                  <dt>SIG − WMS</dt>
                  <dd className={e.mono}>{sig?.estoque === null || sig?.estoque === undefined ? '—' : fmtQtd(Math.round((sig.estoque - totalWms) * 1000) / 1000)}</dd>
                  {porGalpao.map((x) => (
                    <FichaLinha key={x.g} rotulo={`GP ${x.g}`} valor={`picking ${fmtQtd(x.picking)} · aéreo ${fmtQtd(x.aereo)}`} />
                  ))}
                  <dt>Dias de estoque</dt>
                  <dd>
                    {fmtDias(d.giro.dias)}{' '}
                    <span className={e.selo} style={{ color: COR_CATEGORIA[d.giro.categoria] }}>
                      {d.giro.categoria}
                    </span>
                  </dd>
                </dl>
                {sig && (sig.fonte === 'banco' || sig.aviso) && <p className={e.semDado}>{sig.aviso || 'Dados do SIG da última coleta.'}</p>}
              </section>

              <section className={e.secao}>
                <h3>SIG2000</h3>
                {sig ? (
                  <dl className={e.ficha}>
                    <FichaLinha rotulo="Grupo / subgrupo" valor={sig.grupo !== null ? `${sig.grupo} / ${sig.subgrupo ?? '—'}` : '—'} />
                    <FichaLinha rotulo="Situação / tipo" valor={`${sig.status ?? '—'} / ${sig.tipo ?? '—'}`} />
                    <FichaLinha rotulo="Cadastrado em" valor={fmtDataIso(sig.cadastradoEm)} />
                    <FichaLinha rotulo="Custo de aquisição" valor={moeda(sig.custoAquisicao)} />
                    <FichaLinha rotulo="Preço unitário" valor={moeda(sig.precoUnitario)} />
                    <FichaLinha
                      rotulo="Último recebimento"
                      valor={`${fmtDataIso(sig.ultimaEntrada)}${sig.ultimaEntradaQtd !== null ? ` · ${fmtQtd(sig.ultimaEntradaQtd)}` : ''}`}
                    />
                    <FichaLinha rotulo="Última venda" valor={fmtDataIso(sig.ultimaVenda)} />
                  </dl>
                ) : (
                  <p className={e.semDado}>Código não encontrado no SIG2000.</p>
                )}
              </section>

              <section className={e.secao}>
                <h3>Compras</h3>
                <dl className={e.ficha}>
                  <FichaLinha rotulo="Comprador" valor={d.cadastro?.comprador ?? '—'} />
                  <FichaLinha rotulo="Família" valor={d.cadastro?.familia ?? '—'} />
                  <FichaLinha rotulo="Fornecedor" valor={d.cadastro?.fornecedor ?? '—'} />
                  <FichaLinha rotulo="Código Compras (IQS)" valor={d.cadastro?.grupoCompras !== null && d.cadastro ? String(d.cadastro.grupoCompras) : '—'} />
                  {d.cadastro?.observacao && <FichaLinha rotulo="Observação" valor={d.cadastro.observacao} />}
                  <FichaLinha rotulo="Curva / média diária" valor={`${d.giro.curva} / ${fmtMedia(d.giro.media)}`} />
                </dl>
                <div className={e.vendas} aria-label="Vendas por mês">
                  {d.giro.vendas.map((v, i) => (
                    <div key={v.mes} title={`${fmtQtd(v.quantidade)} vendidos${i === d.giro.vendas.length - 1 ? ' (mês atual, até ontem)' : ''}`}>
                      <span className={e.vendasValor}>{fmtQtd(Math.round(v.quantidade))}</span>
                      <span className={e.vendasBarra} style={{ height: `${Math.max(2, (v.quantidade / maxVenda) * 60)}px` }} data-atual={i === d.giro.vendas.length - 1} />
                      <span className={e.vendasMes}>{MESES[Number(v.mes.slice(5, 7)) - 1]}</span>
                    </div>
                  ))}
                </div>
                {d.pendentes.length > 0 && (
                  <table className={e.tabela}>
                    <thead>
                      <tr>
                        <th>Pedido em aberto</th>
                        <th>Previsão</th>
                        <th data-num>Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.pendentes.map((x) => (
                        <tr key={x.pedido}>
                          <td className={e.mono}>{x.pedido}</td>
                          <td>{fmtDataIso(x.previsao)}</td>
                          <td data-num>{fmtQtd(x.saldo)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              <section className={e.secao}>
                <h3>Picking do sistema</h3>
                <dl className={e.ficha}>
                  <dt>Capacidade do picking</dt>
                  <dd>
                    <span className={e.capacidade} data-fonte={d.capacidade.definida !== null ? 'produto' : 'curva'}>
                      {d.capacidade.definida !== null
                        ? `${fmtQtd(d.capacidade.definida)} (definida no produto${d.capacidade.definidaPor ? ` por ${d.capacidade.definidaPor}` : ''})`
                        : d.capacidade.porCurva > 0
                          ? `${fmtQtd(d.capacidade.porCurva)} (curva ${d.giro.curva}: média diária × ${String(d.capacidade.diasCurva).replace('.', ',')} dias)`
                          : 'sem venda no período: defina a capacidade para ter alerta'}
                      {podeEditar && (
                        <button className={e.botaoIcone} onClick={() => setEditando(true)} aria-label="Definir a capacidade do picking" title="Definir a capacidade do produto">
                          <Edit size={14} />
                        </button>
                      )}
                    </span>
                  </dd>
                </dl>
                {d.picking.length ? (
                  <table className={e.tabela}>
                    <thead>
                      <tr>
                        <th>GP</th>
                        <th>Endereço</th>
                        <th data-num>Saldo WMS no endereço</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.picking.map((x) => (
                        <tr key={`${x.galpao}|${x.endereco}`}>
                          <td>{x.galpao}</td>
                          <td className={e.mono}>{x.endereco}</td>
                          <td data-num>{fmtQtd(x.saldoWms)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className={e.semDado}>Sem endereço de picking cadastrado.</p>
                )}
              </section>

              <section className={e.secao}>
                <h3>Endereços no WMS</h3>
                {d.wms.length ? (
                  <table className={e.tabela}>
                    <thead>
                      <tr>
                        <th>GP</th>
                        <th>Endereço</th>
                        <th>Onde</th>
                        <th data-num>Saldo</th>
                        <th data-num>Empenho</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.wms.map((w, i) => (
                        <tr key={i}>
                          <td>{w.galpao}</td>
                          <td className={e.mono}>{fmtEnd(w)}</td>
                          <td>{w.nivel === 0 ? 'Picking (chão)' : `Aéreo (nível ${w.nivel})`}</td>
                          <td data-num>
                            {fmtQtd(w.saldo)}
                            {w.um ? ` ${w.um}` : ''}
                          </td>
                          <td data-num>{w.empenho ? fmtQtd(w.empenho) : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className={e.semDado}>Nenhum endereço com este produto na última leitura do WMS.</p>
                )}
              </section>
            </>
          )}
        </div>
      </aside>
      {editando && d && (
        <PopupCapacidade
          codigo={codigo}
          descricao={d.sig?.descricao ?? codigo}
          definida={d.capacidade.definida}
          porCurva={d.capacidade.porCurva}
          curva={d.giro.curva}
          diasCurva={d.capacidade.diasCurva}
          onFechar={() => setEditando(false)}
          onSalvou={() => {
            setEditando(false);
            setVersao((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}

const FichaLinha = ({ rotulo, valor }: { rotulo: string; valor: string }) => (
  <>
    <dt>{rotulo}</dt>
    <dd>{valor}</dd>
  </>
);
