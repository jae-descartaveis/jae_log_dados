'use client';

import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download, Renew } from '@carbon/icons-react';
import { useRouter } from 'next/navigation';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { textoPausa, useAtualizacaoAtiva } from '@/components/agendamento/SincronizacaoWms';
import { CampoData } from '@/components/comum/CampoData';
import s from '@/components/comum/pagina.module.css';
import p from '@/components/comum/painel.module.css';
import { fmtData, somarDias } from '@/lib/agendamento/regras';
import { fmtQtd } from '@/lib/estoque/picking';
import {
  NOME_PAPELARIA,
  NOME_SITUACAO,
  fmtSeparacao,
  indicadores,
  porConferente,
  type PapelariaPv,
  type PedidoTela,
  type RespostaPedidos,
  type SituacaoPv,
} from '@/lib/estoque/pedidosVenda';
import e from './estoque.module.css';
import m from './pallets.module.css';
import v from './pedidos.module.css';

/** A cópia do WMS é renovada no servidor no máximo 1 vez por minuto; a tela pergunta a cada minuto. */
const INTERVALO_MS = 60_000;
const ORDEM: SituacaoPv[] = ['em_separacao', 'nao_iniciado', 'separado'];
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
type ColunaConf = 'nome' | 'pedidos' | 'concluidos' | 'itens' | 'parte' | 'itensPapelaria' | 'itensUltimaHora' | 'porHora' | 'primeira' | 'ultima' | 'ativo';
const COLUNAS_CONF: { id: ColunaConf; rotulo: string; num?: boolean }[] = [
  { id: 'nome', rotulo: 'Conferente' },
  { id: 'pedidos', rotulo: 'Pedidos', num: true },
  { id: 'concluidos', rotulo: 'Concluídos', num: true },
  { id: 'itens', rotulo: 'Itens', num: true },
  { id: 'parte', rotulo: 'Parte dos itens do dia', num: true },
  { id: 'itensPapelaria', rotulo: 'Papelaria', num: true },
  { id: 'itensUltimaHora', rotulo: 'Última hora', num: true },
  { id: 'porHora', rotulo: 'Itens/hora', num: true },
  { id: 'primeira', rotulo: 'Primeira' },
  { id: 'ultima', rotulo: 'Última' },
  { id: 'ativo', rotulo: 'Situação' },
];
const pct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

/**
 * Pedido de venda do Estoque (15/12/2026): a listagem de pedidos em separação do WMS (Separação / Pedido Venda /
 * Listagem do Nexus), pelo dia de emissão, com o andamento de cada pedido (itens separados ÷ itens) e a marca de
 * papelaria (grupo do produto no SIG, da coleta do Compras). Hoje e ontem se atualizam a cada minuto com a aba visível
 * e no horário. Os indicadores filtram a lista ao clicar.
 */
export function PedidosVenda({ hoje, diaInicial }: { hoje: string; diaInicial: string }) {
  const router = useRouter();
  const ativa = useAtualizacaoAtiva();
  const [dia, setDia] = useState(diaInicial);
  const [dados, setDados] = useState<RespostaPedidos | null>(null);
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(false);
  const [busca, setBusca] = useState('');
  const [carga, setCarga] = useState('');
  const [situacao, setSituacao] = useState<SituacaoPv | ''>('');
  const [papelaria, setPapelaria] = useState<PapelariaPv | 'pendente' | 'finalizada' | ''>('');
  const [aberto, setAberto] = useState<string | null>(null);
  const [conferente, setConferente] = useState('');
  const [ordemConf, setOrdemConf] = useState<{ col: ColunaConf; asc: boolean }>({ col: 'itens', asc: false });
  /** Versão que a tela já tem: o servidor responde sem os pedidos se nada mudou (consumo mínimo). */
  const versao = useRef<string | null>(null);

  const ler = useCallback(async (d: string, atualizar = false) => {
    setLendo(true);
    try {
      const q = new URLSearchParams({ dia: d });
      if (atualizar) q.set('atualizar', '1');
      if (versao.current) q.set('versao', versao.current);
      const r = await fetch(`/api/estoque/pedidos?${q}`, { cache: 'no-store' });
      const j = (await r.json()) as RespostaPedidos & { erro?: string };
      if (!r.ok || !j.pedidos) throw new Error(j.erro ?? 'Erro ao ler os pedidos.');
      versao.current = j.versao;
      setDados((atual) => (j.semMudanca && atual ? { ...atual, lidoEm: j.lidoEm, aviso: j.aviso } : j));
      setErro('');
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Erro ao ler os pedidos.');
    } finally {
      setLendo(false);
    }
  }, []);

  useEffect(() => {
    setDados(null);
    setAberto(null);
    setConferente('');
    versao.current = null;
    ler(dia);
  }, [dia, ler]);
  // Ao vivo: só hoje e ontem, com a aba visível e no horário de atualização.
  useEffect(() => {
    if (!ativa || dia < somarDias(hoje, -1)) return;
    const t = setInterval(() => ler(dia), INTERVALO_MS);
    return () => clearInterval(t);
  }, [ativa, dia, hoje, ler]);

  const trocarDia = (d: string) => {
    if (!d || d > hoje) return;
    setDia(d);
    setCarga('');
    router.replace(d === hoje ? '/estoque/pedidos' : `/estoque/pedidos?dia=${d}`, { scroll: false });
  };

  const pedidos = useMemo(() => dados?.pedidos ?? [], [dados]);
  const cargas = useMemo(() => [...new Set(pedidos.map((x) => x.carga).filter(Boolean))].sort(), [pedidos]);
  const daCarga = useMemo(() => (carga ? pedidos.filter((x) => x.carga === carga) : pedidos), [pedidos, carga]);
  const ind = useMemo(() => indicadores(daCarga, dados?.lidoEm ?? null), [daCarga, dados]);
  const conferentes = useMemo(() => {
    const lista = porConferente(daCarga, dados?.lidoEm ?? null);
    const { col, asc } = ordemConf;
    const val = (c: (typeof lista)[number]): string | number => (col === 'ativo' ? (c.ativo ? 1 : 0) : col === 'porHora' ? (c.porHora ?? -1) : col === 'parte' ? c.itens : c[col]);
    return lista.sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return (asc ? r : -r) || a.nome.localeCompare(b.nome);
    });
  }, [daCarga, dados, ordemConf]);
  // Primeiro clique: texto de A a Z, números do maior para o menor.
  const ordenarConf = (col: ColunaConf) =>
    setOrdemConf((o) => ({ col, asc: o.col === col ? !o.asc : COLUNAS_CONF.find((x) => x.id === col)?.num !== true }));
  const lista = useMemo(() => {
    const t = busca.trim().toUpperCase();
    return daCarga
      .filter((x) => {
        if (situacao && x.situacao !== situacao) return false;
        if (conferente && !x.itens.some((i) => i.separadoPor === conferente)) return false;
        if (papelaria === 'pendente') {
          if (x.papelaria === 'sem' || x.situacao === 'separado') return false;
        } else if (papelaria === 'finalizada') {
          if (x.papelaria === 'sem' || x.situacao !== 'separado') return false;
        } else if (papelaria && x.papelaria !== papelaria) return false;
        if (!t) return true;
        return x.pedido.includes(t) || x.cliente.toUpperCase().includes(t) || x.codCliente.includes(t) || x.itens.some((i) => i.sku.includes(t));
      })
      .sort((a, b) => ORDEM.indexOf(a.situacao) - ORDEM.indexOf(b.situacao) || b.andamento - a.andamento || a.pedido.localeCompare(b.pedido));
  }, [daCarga, busca, situacao, papelaria, conferente]);

  const filtro = <T extends string>(atual: T | '', valor: T, set: (x: T | '') => void) => set(atual === valor ? '' : valor);

  return (
    <main className={s.pagina} style={{ maxWidth: 1400 }}>
      <div className={e.cabecalho}>
        <div>
          <h1 className={s.titulo}>Pedido de venda</h1>
          <p className={s.sub}>
            Pedidos em separação no WMS pelo dia de emissão, com o andamento de cada um (itens separados ÷ itens) e a marca de papelaria pelo grupo do produto no SIG.
            {dados?.lidoEm ? ` Lido do WMS às ${hora(dados.lidoEm)}.` : ''}
            {dia >= somarDias(hoje, -1) ? ` Atualiza a cada minuto.${textoPausa(ativa)}` : ''}
          </p>
        </div>
        <div className={e.botoesCabecalho}>
          <button className={p.botao} onClick={() => exportarCsv(lista, dia)} disabled={lista.length === 0} title="Baixa a lista como está filtrada">
            <Download size={16} /> CSV
          </button>
          <button className={p.botao} onClick={() => ler(dia, true)} disabled={lendo}>
            <Renew size={16} /> {lendo ? 'Lendo…' : 'Atualizar'}
          </button>
        </div>
      </div>

      <div className={e.filtros}>
        <label>
          <span className="rotulo">Emissão</span>
          <span className={v.navDia}>
            <button className={e.botaoIcone} onClick={() => trocarDia(somarDias(dia, -1))} aria-label="Dia anterior">
              <ChevronLeft size={16} />
            </button>
            <CampoData value={dia} max={hoje} onChange={trocarDia} aria-label="Dia de emissão" />
            <button className={e.botaoIcone} onClick={() => trocarDia(somarDias(dia, 1))} disabled={dia >= hoje} aria-label="Próximo dia">
              <ChevronRight size={16} />
            </button>
            <span className={p.segmentado} style={{ marginTop: 0 }}>
              <button aria-pressed={dia === hoje} onClick={() => trocarDia(hoje)}>
                Hoje
              </button>
            </span>
          </span>
        </label>
        <label>
          <span className="rotulo">Carga</span>
          <select value={carga} onChange={(x) => setCarga(x.target.value)} aria-label="Carga">
            <option value="">Todas</option>
            {cargas.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>

      {erro && <div className={p.erro}>{erro}</div>}
      {dados?.aviso && <p className={p.dica}>{dados.aviso}</p>}

      {/* Linha 1 (maior): total e andamento. Linha 2: o caminho do pedido, ligado por setas. */}
      <div className={v.indicadoresTopo}>
        <Indicador rotulo="Pedidos" valor={fmtQtd(ind.pedidos)} grande ativo={!situacao && !papelaria} onClick={() => (setSituacao(''), setPapelaria(''))}>
          <span className={v.detalhe}>{fmtQtd(ind.itens)} itens · clique para ver todos</span>
        </Indicador>
        <div className={`${m.indicador} ${v.grande}`}>
          <span className="rotulo">Andamento</span>
          <strong>{pct(ind.andamento)}</strong>
          <span className={m.barra} data-grossa>
            <span style={{ width: `${ind.andamento}%` }} />
          </span>
          <span className={v.detalhe}>
            {fmtQtd(ind.itensSeparados)} de {fmtQtd(ind.itens)} itens separados
          </span>
        </div>
      </div>
      <div className={v.fluxo}>
        <Indicador rotulo="Não iniciados" valor={fmtQtd(ind.naoIniciados)} tom="cinza" ativo={situacao === 'nao_iniciado'} onClick={() => filtro(situacao, 'nao_iniciado', setSituacao)} />
        <ArrowRight size={20} className={v.seta} aria-hidden />
        <Indicador rotulo="Em separação" valor={fmtQtd(ind.emSeparacao)} tom="amarelo" ativo={situacao === 'em_separacao'} onClick={() => filtro(situacao, 'em_separacao', setSituacao)} />
        <ArrowRight size={20} className={v.seta} aria-hidden />
        <Indicador rotulo="Separados" valor={fmtQtd(ind.separados)} tom="verde" ativo={situacao === 'separado'} onClick={() => filtro(situacao, 'separado', setSituacao)} />
      </div>
      {/* Papelaria: número / total. As três primeiras sobre todos os pedidos; as duas últimas sobre os pedidos com papelaria. */}
      <div className={`${m.indicadores} ${v.indicadores5}`}>
        <Indicador rotulo="Só papelaria" valor={<Fracao n={ind.soPapelaria} total={ind.pedidos} />} tom="pap" ativo={papelaria === 'so'} onClick={() => filtro(papelaria, 'so', setPapelaria)}>
          <span className={v.detalhe}>dos pedidos</span>
        </Indicador>
        <Indicador rotulo="Contém papelaria" valor={<Fracao n={ind.contemPapelaria} total={ind.pedidos} />} tom="pap" ativo={papelaria === 'contem'} onClick={() => filtro(papelaria, 'contem', setPapelaria)}>
          <span className={v.detalhe}>dos pedidos (papelaria e outros itens)</span>
        </Indicador>
        <Indicador rotulo="Sem papelaria" valor={<Fracao n={ind.semPapelaria} total={ind.pedidos} />} ativo={papelaria === 'sem'} onClick={() => filtro(papelaria, 'sem', setPapelaria)}>
          <span className={v.detalhe}>dos pedidos</span>
        </Indicador>
        <Indicador rotulo="Com papelaria finalizados" valor={<Fracao n={ind.papelariaFinalizados} total={ind.comPapelaria} />} tom="verde" ativo={papelaria === 'finalizada'} onClick={() => filtro(papelaria, 'finalizada', setPapelaria)}>
          <span className={v.detalhe}>dos pedidos com papelaria, já separados</span>
        </Indicador>
        <Indicador rotulo="Com papelaria a separar" valor={<Fracao n={ind.papelariaPendente} total={ind.comPapelaria} />} tom="amarelo" ativo={papelaria === 'pendente'} onClick={() => filtro(papelaria, 'pendente', setPapelaria)}>
          <span className={v.detalhe}>dos pedidos com papelaria, ainda abertos</span>
        </Indicador>
      </div>

      <div className={e.filtros}>
        <label>
          <span className="rotulo">Buscar</span>
          <input value={busca} onChange={(x) => setBusca(x.target.value)} placeholder="Pedido, cliente ou código do produto" aria-label="Buscar" />
        </label>
        <label>
          <span className="rotulo">Situação</span>
          <select value={situacao} onChange={(x) => setSituacao(x.target.value as SituacaoPv | '')} aria-label="Situação">
            <option value="">Todas</option>
            {ORDEM.map((x) => (
              <option key={x} value={x}>
                {NOME_SITUACAO[x]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="rotulo">Papelaria</span>
          <select value={papelaria} onChange={(x) => setPapelaria(x.target.value as PapelariaPv | 'pendente' | '')} aria-label="Papelaria">
            <option value="">Todos</option>
            <option value="so">Só papelaria</option>
            <option value="contem">Contém papelaria</option>
            <option value="sem">Sem papelaria</option>
            <option value="pendente">Com papelaria a separar</option>
          </select>
        </label>
        {dados && (
          <span className={e.contagem}>
            {lista.length === daCarga.length ? `${daCarga.length} pedidos` : `${lista.length} de ${daCarga.length} pedidos`}
          </span>
        )}
      </div>

      {conferente && (
        <p className={p.dica}>
          Mostrando os pedidos em que <strong>{conferente}</strong> separou.{' '}
          <button type="button" className={p.botao} onClick={() => setConferente('')}>
            Tirar filtro
          </button>
        </p>
      )}
      <div className={`${e.tabelaCaixa} ${v.listaMaior}`}>
        <table className={e.tabela}>
          <thead>
            <tr>
              <th>Pedido</th>
              <th>Carga</th>
              <th>Cliente</th>
              <th>Transportadora</th>
              <th data-num>Itens</th>
              <th className={v.colAndamento}>Andamento</th>
              <th>Situação</th>
              <th>Papelaria</th>
              <th>Última separação</th>
              <th aria-label="Itens" />
            </tr>
          </thead>
          <tbody>
            {lista.slice(0, 1000).map((x) => (
              <Fragment key={x.pedido}>
                <tr className={e.linhaClicavel} aria-selected={aberto === x.pedido} onClick={() => setAberto(aberto === x.pedido ? null : x.pedido)}>
                  <td className={e.mono}>{x.pedido}</td>
                  <td className={e.mono}>{x.carga}</td>
                  <td className={e.descricao} title={`${x.codCliente} · ${x.cliente}`}>
                    {x.cliente}
                  </td>
                  <td className={e.descricao} title={x.transportadora}>
                    {x.transportadora}
                  </td>
                  <td data-num>
                    {x.separados}/{x.total}
                  </td>
                  <td className={v.colAndamento}>
                    <span className={v.andamento}>
                      <span className={m.barra} data-grossa>
                        <span style={{ width: `${x.andamento}%` }} />
                      </span>
                      <span className={e.mono}>{pct(x.andamento)}</span>
                    </span>
                  </td>
                  <td>
                    <span className={e.selo} data-pv={x.situacao}>
                      {NOME_SITUACAO[x.situacao]}
                    </span>
                  </td>
                  <td>
                    <span className={e.selo} data-pv={`pap-${x.papelaria}`}>
                      {NOME_PAPELARIA[x.papelaria]}
                    </span>
                  </td>
                  <td className={e.mono}>{fmtSeparacao(x.ultimaSeparacao)}</td>
                  <td className={e.acoes}>{aberto === x.pedido ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</td>
                </tr>
                {aberto === x.pedido && (
                  <tr className={v.linhaItens}>
                    <td colSpan={10}>
                      <ItensPedido pedido={x} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
        {!dados && !erro && <div className={e.vazio}>Lendo os pedidos do WMS…</div>}
        {dados && pedidos.length === 0 && <div className={e.vazio}>Nenhum pedido com emissão em {fmtData(dia)} no WMS.</div>}
        {dados && pedidos.length > 0 && lista.length === 0 && <div className={e.vazio}>Nenhum pedido com esse filtro.</div>}
        {lista.length > 1000 && <div className={e.vazio}>Mostrando 1.000 de {lista.length} pedidos: use os filtros para ver o resto.</div>}
      </div>

      <h2 className={v.tituloSecao}>
        Por conferente
        <span className={v.detalhe}>
          <strong>{fmtQtd(ind.separadoresAtivos)}</strong> {ind.separadoresAtivos === 1 ? 'ativo' : 'ativos'} agora (separaram nos últimos 30 min) ·{' '}
          {fmtQtd(ind.itensUltimaHora)} itens na última hora · {conferentes.length} {conferentes.length === 1 ? 'conferente' : 'conferentes'} no dia{carga ? ` · carga ${carga}` : ''} · clique para ver os pedidos
        </span>
      </h2>
      <div className={e.tabelaCaixa}>
        <table className={e.tabela}>
          <thead>
            <tr>
              {COLUNAS_CONF.map((x) => (
                <th
                  key={x.id}
                  data-num={x.num || undefined}
                  className={`${v.thOrdena} ${x.id === 'parte' ? v.colAndamento : ''}`}
                  aria-sort={ordemConf.col === x.id ? (ordemConf.asc ? 'ascending' : 'descending') : undefined}
                >
                  <button type="button" onClick={() => ordenarConf(x.id)}>
                    {x.rotulo}
                    {ordemConf.col === x.id && (ordemConf.asc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {conferentes.map((c) => {
              const parte = ind.itensSeparados ? (c.itens / ind.itensSeparados) * 100 : 0;
              return (
                <tr
                  key={c.nome}
                  className={e.linhaClicavel}
                  aria-selected={conferente === c.nome}
                  onClick={() => setConferente(conferente === c.nome ? '' : c.nome)}
                >
                  <td>{c.nome}</td>
                  <td className={e.mono} data-num>{fmtQtd(c.pedidos)}</td>
                  <td className={e.mono} data-num>{fmtQtd(c.concluidos)}</td>
                  <td className={e.mono} data-num>{fmtQtd(c.itens)}</td>
                  <td className={v.colAndamento}>
                    <span className={v.andamento}>
                      <span className={m.barra} data-grossa>
                        <span style={{ width: `${Math.min(100, parte)}%` }} />
                      </span>
                      <span className={e.mono}>{pct(Math.round(parte * 10) / 10)}</span>
                    </span>
                  </td>
                  <td className={e.mono} data-num>{fmtQtd(c.itensPapelaria)}</td>
                  <td className={e.mono} data-num>{fmtQtd(c.itensUltimaHora)}</td>
                  <td className={e.mono} data-num>{c.porHora === null ? '' : c.porHora.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</td>
                  <td className={e.mono}>{fmtSeparacao(c.primeira || null)}</td>
                  <td className={e.mono}>{fmtSeparacao(c.ultima || null)}</td>
                  <td>
                    <span className={e.selo} data-pv={c.ativo ? 'separado' : 'nao_iniciado'}>
                      {c.ativo ? 'Ativo' : 'Parado'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {dados && conferentes.length === 0 && <div className={e.vazio}>Nenhum item separado ainda.</div>}
      </div>

    </main>
  );
}

function Indicador({
  rotulo,
  valor,
  ativo,
  tom,
  grande,
  onClick,
  children,
}: {
  rotulo: string;
  valor: React.ReactNode;
  ativo: boolean;
  tom?: string;
  grande?: boolean;
  onClick: () => void;
  children?: React.ReactNode;
}) {
  return (
    <button type="button" className={`${m.indicador} ${v.indicadorBotao} ${grande ? v.grande : ''}`} data-tom={tom} aria-pressed={ativo} onClick={onClick}>
      <span className="rotulo">{rotulo}</span>
      <strong>{valor}</strong>
      {children}
    </button>
  );
}

/** Itens do pedido: quem separou e quando, e o grupo do SIG (papelaria marcada). */
function ItensPedido({ pedido }: { pedido: PedidoTela }) {
  return (
    <table className={`${e.tabela} ${v.tabelaItens}`}>
      <thead>
        <tr>
          <th>Item</th>
          <th>Código</th>
          <th>Descrição</th>
          <th data-num>Quantidade</th>
          <th>Grupo SIG</th>
          <th>Separado por</th>
          <th>Separado em</th>
        </tr>
      </thead>
      <tbody>
        {pedido.itens.map((i) => (
          <tr key={`${i.item}-${i.sku}`}>
            <td className={e.mono}>{i.item}</td>
            <td className={e.mono}>{i.sku}</td>
            <td className={e.descricao} title={i.descricao}>
              {i.descricao}
            </td>
            <td data-num>{fmtQtd(i.qtde)}</td>
            <td>
              {i.grupo ?? '—'}
              {i.papelaria && (
                <span className={e.selo} data-pv="pap-so" style={{ marginLeft: 8 }}>
                  Papelaria
                </span>
              )}
            </td>
            <td>{i.separadoPor ?? <span className={e.semDado}>a separar</span>}</td>
            <td className={e.mono}>{fmtSeparacao(i.separadoEm)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** CSV da lista filtrada, no formato da exportação do Monitoramento (BOM, ";", campos entre aspas). Uma linha por pedido. */
function exportarCsv(linhas: PedidoTela[], dia: string) {
  const cab = ['Emissão', 'Pedido', 'Carga', 'Cód. cliente', 'Cliente', 'Transportadora', 'Itens', 'Separados', 'Andamento (%)', 'Situação', 'Papelaria', 'Itens de papelaria', 'Conferentes', 'Última separação'];
  const esc = (x: unknown) => `"${String(x ?? '').replace(/"/g, '""')}"`;
  const corpo = linhas.map((x) =>
    [
      fmtData(x.emissao),
      x.pedido,
      x.carga,
      x.codCliente,
      x.cliente,
      x.transportadora,
      x.total,
      x.separados,
      x.andamento.toFixed(1).replace('.', ','),
      NOME_SITUACAO[x.situacao],
      NOME_PAPELARIA[x.papelaria],
      x.itensPapelaria,
      [...new Set(x.itens.map((i) => i.separadoPor).filter(Boolean))].join(', '),
      fmtSeparacao(x.ultimaSeparacao),
    ]
      .map(esc)
      .join(';'),
  );
  const csv = '\uFEFF' + [cab.map(esc).join(';'), ...corpo].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `jae-pedidos-venda-${dia}.csv`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** "número / total" do indicador, com o total menor. */
function Fracao({ n, total }: { n: number; total: number }) {
  return (
    <>
      {fmtQtd(n)}
      <span className={v.total}> / {fmtQtd(total)}</span>
    </>
  );
}
