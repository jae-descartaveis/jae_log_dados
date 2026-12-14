'use client';

import { Add, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, DeliveryTruck, Edit, EventSchedule, Information, Printer, Search, TrashCan, View, WarningAlt } from '@carbon/icons-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { consumoMin, DIAS_CARREGADOS, diaSemana, fmtData, fmtMin, fmtNum, linhasDeNotas, NOME_ESTADO, ocupacaoDia, ocupacaoPortoes, resumir, semBaixa, somarDias, textoBusca, type LinhaNota } from '@/lib/agendamento/regras';
import type { EstadoAgendamento } from '@/lib/agendamento/tipos';
import { useDadosAgendamento } from './DadosAgendamento';
import { DetalheAgendamento, SeloParte } from './DetalheAgendamento';
import { FormAgendamento } from './FormAgendamento';
import { BotaoNf, MenuNfe, nfAbrivel } from './ItensNfe';
import { BuscarNotasNfe } from './BuscarNotasNfe';
import { Situacao } from './Reagendar';
import s from './agendamento.module.css';

/**
 * Visões da tabela. Anual (02/12/2026): do dia escolhido até 1 ano para trás. Toda a base fica num botão
 * pequeno à parte: é a única que traz o histórico inteiro do banco e quase nunca é usada.
 */
type Visao = 'dia' | 'proximos' | 'anual' | 'todos';
type Coluna = 'senha' | 'dataAgenda' | 'fornecedor' | 'tipoProduto' | 'ordemCompra' | 'nfNumero' | 'quantidade' | 'pesoKg' | 'local' | 'estado';

const COLUNAS: { id: Coluna; rotulo: string; num?: boolean }[] = [
  { id: 'senha', rotulo: 'Senha' },
  { id: 'dataAgenda', rotulo: 'Data' },
  { id: 'fornecedor', rotulo: 'Fornecedor' },
  { id: 'tipoProduto', rotulo: 'Produto' },
  { id: 'ordemCompra', rotulo: 'OC' },
  { id: 'nfNumero', rotulo: 'NF' },
  { id: 'quantidade', rotulo: 'Volumes', num: true },
  { id: 'pesoKg', rotulo: 'Peso (kg)', num: true },
  { id: 'local', rotulo: 'Local' },
  { id: 'estado', rotulo: 'Situação' },
];

/**
 * Agenda: substitui a tela "Agendamento" do sistema atual.
 * Como lá, marca-se uma linha e as ações da barra valem para ela (Recebimento, Ver detalhes, Editar).
 * Uma busca única no lugar de "Pesquisar/Filtrar por coluna", indicadores do dia e tabela ordenável.
 */
export function Agenda({ podeEditar }: { podeEditar: boolean }) {
  const { hoje, lista, cadastros, janela, salvar, excluir, carregandoHistorico, garantir } = useDadosAgendamento();
  const router = useRouter();
  const [data, setData] = useState(hoje);
  const [visao, setVisao] = useState<Visao>('dia');
  const [busca, setBusca] = useState('');
  const [estado, setEstado] = useState<'' | EstadoAgendamento | 'sem_baixa'>('');
  const [local, setLocal] = useState('');
  const [ordem, setOrdem] = useState<{ col: Coluna; asc: boolean }>({ col: 'dataAgenda', asc: true });
  const [marcadoId, setMarcadoId] = useState<number | null>(null);
  /** Linha (agendamento-nota) com o menu de itens da NF-e aberto (02/12/2026). */
  const [nfAberta, setNfAberta] = useState<string | null>(null);
  const [painel, setPainel] = useState<'novo' | 'editar' | 'ver' | 'reagendar' | null>(null);
  /** Agendamento com os itens de TODAS as NFs abertos ("Ver NFs" do Ao vivo, 04/12/2026). */
  const [nfsDoCarro, setNfsDoCarro] = useState<number | null>(null);
  const menuCarro = useRef<HTMLTableRowElement>(null);
  // ?agendamento=<id>&nfs=1 (vindo do Ao vivo): vai para o dia da entrega, marca a linha e abre todas as NFs.
  const params = useSearchParams();
  const pedidoNfs = params.get('nfs') === '1' ? Number(params.get('agendamento')) || null : null;
  useEffect(() => {
    if (!pedidoNfs) return;
    const a = lista.find((x) => x.id === pedidoNfs);
    if (!a) return;
    setVisao('dia');
    setData(a.dataAgenda);
    setBusca('');
    setEstado('');
    setLocal('');
    setMarcadoId(a.id);
    setNfAberta(null);
    setNfsDoCarro(a.id);
    // Tira o pedido da URL: atualizar a página ou mudar de dia não reabre.
    router.replace('/agendamento', { scroll: false });
  }, [pedidoNfs, lista, router]);
  useEffect(() => {
    if (nfsDoCarro !== null) menuCarro.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [nfsDoCarro, data]);
  const umAnoAntes = somarDias(data, -365);
  // Só o que a visão precisa vem do banco (02/12/2026): DIAS_CARREGADOS antes do dia escolhido; Anual, 1 ano;
  // Toda a base, tudo. O layout já traz os últimos DIAS_CARREGADOS dias e o futuro.
  useEffect(() => {
    garantir(visao === 'todos' ? 'tudo' : visao === 'anual' ? umAnoAntes : somarDias(data, -DIAS_CARREGADOS)).catch((e) => alert(e instanceof Error ? e.message : 'Erro ao ler os agendamentos.'));
  }, [visao, data, umAnoAntes, garantir]);

  // Indicadores sempre do dia escolhido, independente da visão da tabela.
  const resumo = resumir(lista.filter((a) => a.dataAgenda === data));
  // Limite de tempo de recebimento (Parâmetros → janela de recebimento).
  const ocupacao = ocupacaoDia(lista, data, janela);
  // Para marcar as linhas de qualquer dia (visões "a partir do dia" e "todos").
  const acimaPorDia = useMemo(() => {
    const dias = [...new Set(lista.map((a) => a.dataAgenda))];
    return new Set(dias.flatMap((d) => [...ocupacaoDia(lista, d, janela).acima]));
  }, [lista, janela]);
  const pctOcupacao = ocupacao.limite ? ocupacao.total / ocupacao.limite : 0;
  // Mesmo cálculo separado por portão (local "85/89" ocupa os dois), mostrado abaixo da tabela.
  const porPortao = ocupacaoPortoes(lista, data, janela, cadastros.locais);

  const { agendamentos: filtrados, linhas } = useMemo(() => {
    const termo = busca.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    const filtradas = lista.filter((a) => {
      if (visao === 'dia' && a.dataAgenda !== data) return false;
      if (visao === 'proximos' && a.dataAgenda < data) return false;
      if (visao === 'anual' && (a.dataAgenda < umAnoAntes || a.dataAgenda > data)) return false;
      if (estado === 'sem_baixa' ? !semBaixa(a, hoje) : estado && a.estado !== estado) return false;
      if (local && a.local !== local) return false;
      if (termo && !termo.split(/\s+/).every((t) => textoBusca(a).includes(t))) return false;
      return true;
    });
    // Uma linha por nota; notas do mesmo agendamento ficam juntas no desempate.
    const valor = (l: LinhaNota) => (ordem.col in l.nota ? l.nota[ordem.col as keyof typeof l.nota] : l.a[ordem.col as keyof typeof l.a]) ?? "";
    const dir = ordem.asc ? 1 : -1;
    const ls = linhasDeNotas(filtradas).sort((x, y) => {
      const a = valor(x);
      const b = valor(y);
      const c = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'pt-BR', { numeric: true });
      return c * dir || x.a.senha.localeCompare(y.a.senha) || x.i - y.i;
    });
    return { agendamentos: filtradas, linhas: ls };
  }, [lista, data, visao, busca, estado, local, ordem, hoje, umAnoAntes]);

  // A marcação só vale para uma linha visível na lista.
  const marcado = filtrados.find((a) => a.id === marcadoId) ?? null;
  const podeReceber = marcado !== null && marcado.estado !== 'cancelado';

  const podeReagendar = marcado !== null && (marcado.estado === 'agendado' || marcado.estado === 'nao_entregue');

  /** Salva pelo painel; se a data mudou (reagendamento), a lista acompanha o novo dia para a linha continuar marcada. */
  const salvarDoPainel = async (a: (typeof lista)[number]) => {
    try {
      await salvar(a);
      if (visao === 'dia' && a.dataAgenda !== data) setData(a.dataAgenda);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Erro ao salvar.');
    }
  };

  /** Excluir direto da barra (30/11/2026), com confirmação: apaga o agendamento com as notas e a baixa. */
  const excluirMarcado = async () => {
    if (!marcado) return;
    const notas = marcado.notas.length > 1 ? ` e as ${marcado.notas.length} notas` : '';
    if (!confirm(`Excluir o agendamento ${marcado.senha} (${marcado.fornecedor})${notas}? Ele some da agenda e não dá para desfazer.`)) return;
    try {
      await excluir(marcado.id);
      setMarcadoId(null);
      setPainel(null);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Erro ao excluir.');
    }
  };

  const irParaRecebimento = () => marcado && podeReceber && router.push(`/agendamento/recebimento?agendamento=${marcado.id}`);
  const ordenar = (col: Coluna) => setOrdem((o) => ({ col, asc: o.col === col ? !o.asc : true }));

  return (
    <main className={s.pagina}>
      <div className={s.cabecalho}>
        <div>
          <h1 className={s.titulo}>Agenda</h1>
          <p className={s.sub}>Cargas de fornecedores agendadas. Marque uma linha e use as ações da barra.</p>
        </div>
        <div className={s.acoes}>
          <BuscarNotasNfe podeEditar={podeEditar} />
          <Link href={`/agendamento/relatorio?data=${data}`} className={p.botao}>
            <Printer size={16} /> Agendamento diário
          </Link>
          {podeEditar && (
            <button
              className={p.botaoPrim}
              onClick={() => {
                setMarcadoId(null);
                setPainel('novo');
              }}
            >
              <Add size={16} /> Novo agendamento
            </button>
          )}
        </div>
      </div>


      <section className={s.filtros} aria-label="Filtros">
        <label>
          <span className="rotulo">Dia</span>
          <span className={s.navData}>
            <button className={s.navBotao} onClick={() => setData(somarDias(data, -1))} aria-label="Dia anterior">
              <ChevronLeft size={16} />
            </button>
            <input type="date" value={data} onChange={(e) => e.target.value && setData(e.target.value)} />
            <button className={s.navBotao} onClick={() => setData(somarDias(data, 1))} aria-label="Próximo dia">
              <ChevronRight size={16} />
            </button>
            {data !== hoje && (
              <button className={p.botao} style={{ marginLeft: 8 }} onClick={() => setData(hoje)}>
                Hoje
              </button>
            )}
            <span className={s.diaSemana}>{diaSemana(data)}</span>
          </span>
        </label>
        <label>
          <span className="rotulo">Mostrar</span>
          <span className={s.linhaVisao}>
            <span className={p.segmentado} style={{ marginTop: 0 }}>
              {(
                [
                  ['dia', 'Diária'],
                  ['proximos', 'Todas as próximas'],
                  ['anual', 'Anual'],
                ] as const
              ).map(([v, r]) => (
                <button key={v} aria-pressed={visao === v} onClick={() => setVisao(v)}>
                  {r}
                </button>
              ))}
            </span>
            <button
              type="button"
              className={s.botaoBase}
              aria-pressed={visao === 'todos'}
              onClick={() => setVisao(visao === 'todos' ? 'dia' : 'todos')}
              title="Traz do banco todos os agendamentos desde o início. Demora e pesa no consumo: use só quando o Anual não bastar."
            >
              {visao === 'todos' ? 'Sair de toda a base' : 'Toda a base'}
            </button>
          </span>
        </label>
        <label className={s.busca}>
          <span className="rotulo">Buscar</span>
          <span className={s.buscaCaixa}>
            <Search size={16} />
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Fornecedor, OC, NF, senha, produto..." />
          </span>
        </label>
        <label>
          <span className="rotulo">Situação</span>
          <select value={estado} onChange={(e) => setEstado(e.target.value as '' | EstadoAgendamento | 'sem_baixa')}>
            <option value="">Todas</option>
            {(Object.keys(NOME_ESTADO) as EstadoAgendamento[]).map((k) => (
              <option key={k} value={k}>
                {NOME_ESTADO[k]}
              </option>
            ))}
            <option value="sem_baixa">Sem baixa (dia passado)</option>
          </select>
        </label>
        <label>
          <span className="rotulo">Local</span>
          <select value={local} onChange={(e) => setLocal(e.target.value)}>
            <option value="">Todos</option>
            {cadastros.locais.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
      </section>

      <section className={s.kpis} style={{ '--n': 4 } as React.CSSProperties} aria-label={`Indicadores de ${fmtData(data)}`}>
        <div className={s.kpi}>
          <span className="rotulo">Notas agendadas</span>
          <div className={s.kpiValor}>{resumo.notas}</div>
          <div className={s.kpiCtx}>
            em {resumo.carros} agendamento(s) · {fmtData(data)}
          </div>
        </div>
        <div className={s.kpi}>
          <span className="rotulo">Volumes</span>
          <div className={s.kpiValor}>{fmtNum(resumo.volumes)}</div>
          <div className={s.kpiCtx}>no dia</div>
        </div>
        <div className={s.kpi}>
          <span className="rotulo">Peso</span>
          <div className={s.kpiValor}>{fmtNum(resumo.pesoKg)}</div>
          <div className={s.kpiCtx}>kg</div>
        </div>
        <div className={s.kpi}>
          <span className="rotulo">Tempo médio em recebimento</span>
          <div className={s.kpiValor}>{resumo.descargaMediaMin !== null ? fmtMin(resumo.descargaMediaMin) : '—'}</div>
          <div className={s.kpiCtx}>entrada para descarga → saída</div>
        </div>
      </section>

      <section className={s.ocupacao} data-estourou={ocupacao.total > ocupacao.limite} aria-label="Tempo de recebimento previsto no dia">
        <div className={s.ocupacaoTexto}>
          <span className="rotulo">Tempo de recebimento previsto · {fmtData(data)}</span>
          <strong>
            {fmtMin(ocupacao.total)} de {fmtMin(ocupacao.limite)}
          </strong>
          <span className={s.kpiCtx}>
            {Math.round(pctOcupacao * 100)}% da capacidade · previsão de cada carga + {janela.margemSegurancaMin} min de margem · {janela.boxes} box(es) de {janela.horarioInicial} a {janela.horarioFinal}
          </span>
        </div>
        <div className={s.ocupacaoBarra}>
          <span style={{ width: `${Math.min(100, pctOcupacao * 100)}%` }} />
        </div>
      </section>

      {/* Barra de ações da linha marcada (no sistema atual: Recebimento, Salvar, Excluir na barra de cima). */}
      <div className={s.barraLinha} data-ativa={marcado !== null}>
        <span className={s.marcadoTexto}>
          {marcado ? (
            <>
              Marcado: <span className="mono">{marcado.senha}</span> · {marcado.fornecedor} · {marcado.notas.length} nota(s) · OC{' '}
              <span className="mono">{[...new Set(marcado.notas.map((n) => n.ordemCompra))].join(', ')}</span>
            </>
          ) : (
            'Nenhuma linha marcada. Clique numa linha da tabela.'
          )}
        </span>
        <div className={s.acoes}>
          <button className={p.botao} disabled={!marcado} onClick={() => setPainel('ver')}>
            <View size={16} /> Ver detalhes
          </button>
          {podeEditar && (
            <>
              <button className={p.botao} disabled={!marcado} onClick={() => setPainel('editar')}>
                <Edit size={16} /> Editar
              </button>
              <button className={p.botao} disabled={!podeReagendar} onClick={() => setPainel('reagendar')}>
                <EventSchedule size={16} /> Reagendar
              </button>
              <button className={p.botao} disabled={!marcado} onClick={excluirMarcado} title="Excluir o agendamento marcado (pede confirmação)">
                <TrashCan size={16} /> Excluir
              </button>
              <button
                className={p.botaoPrim}
                disabled={!podeReceber}
                onClick={irParaRecebimento}
                title={marcado?.estado === 'cancelado' ? 'Agendamento cancelado' : 'Abrir o recebimento com os dados deste agendamento'}
              >
                <DeliveryTruck size={16} /> Recebimento
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sem rolagem interna: todas as linhas aparecem direto na página (26/11/2026). */}
      <div className={s.tabelaCaixa} style={{ minHeight: 0, maxHeight: 'none' }}>
        <table className={s.tabela}>
          <thead>
            <tr>
              {COLUNAS.map((c) => (
                <th key={c.id} data-num={c.num || undefined} aria-sort={ordem.col === c.id ? (ordem.asc ? 'ascending' : 'descending') : undefined}>
                  <button onClick={() => ordenar(c.id)}>
                    {c.rotulo}
                    {ordem.col === c.id && (ordem.asc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map(({ a, nota, i }, k) => (
              <Fragment key={`${a.id}-${i}`}>
                <tr
                  // Nota seguinte do mesmo agendamento (logo abaixo): dados do carro em cinza, para agrupar visualmente.
                  data-continua={k > 0 && linhas[k - 1].a.id === a.id}
                  data-estado={a.estado}
                  data-sem-baixa={semBaixa(a, hoje)}
                  data-acima-limite={acimaPorDia.has(a.id)}
                  data-selecionado={marcado?.id === a.id}
                  aria-selected={marcado?.id === a.id}
                  onClick={() => setMarcadoId(a.id)}
                  onDoubleClick={() => {
                    setMarcadoId(a.id);
                    setPainel('ver');
                  }}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === ' ') {
                      e.preventDefault();
                      setMarcadoId(a.id);
                    }
                    if (e.key === 'Enter') {
                      setMarcadoId(a.id);
                      setPainel('ver');
                    }
                  }}
                >
                  <td className={`mono ${s.doCarro}`} style={{ whiteSpace: 'nowrap' }}>
                    {a.senha}
                    <SeloParte a={a} lista={lista} />
                  </td>
                  <td className={s.doCarro}>{fmtData(a.dataAgenda)}</td>
                  <td className={`${s.fornecedor} ${s.doCarro}`} title={a.fornecedor}>
                    {a.fornecedor}
                    {a.notas.length > 1 && i === 0 && <span className={s.qtdNotas}>{a.notas.length} NFs</span>}
                  </td>
                  <td>{nota.tipoProduto}</td>
                  <td className="mono">{nota.ordemCompra}</td>
                  <td className="mono">
                    {nfAbrivel(nota.nfNumero, a.dataAgenda) ? (
                      <BotaoNf nf={nota.nfNumero!} aberta={nfAberta === `${a.id}-${i}`} onClick={() => setNfAberta(nfAberta === `${a.id}-${i}` ? null : `${a.id}-${i}`)} />
                    ) : (
                      (nota.nfNumero ?? '—')
                    )}
                  </td>
                  <td data-num>{fmtNum(nota.quantidade)}</td>
                  <td data-num>{nota.pesoKg ? fmtNum(nota.pesoKg, 2) : '—'}</td>
                  <td className={s.doCarro}>{a.local}</td>
                  <td className={s.doCarro}>
                    <Situacao a={a} hoje={hoje} />
                    {acimaPorDia.has(a.id) && i === 0 && (
                      <span className={s.tagLimite} title={`Entrou com o dia já acima do limite de tempo (${fmtMin(consumoMin(a, janela))} previstos)`}>
                        Acima do limite
                      </span>
                    )}
                  </td>
                </tr>
                {nfAberta === `${a.id}-${i}` && nota.nfNumero && (
                  <tr className={s.linhaNfe}>
                    <td colSpan={COLUNAS.length}>
                      <MenuNfe nfs={[nota.nfNumero]} fornecedor={a.fornecedor} dataAgenda={a.dataAgenda} onFechar={() => setNfAberta(null)} />
                    </td>
                  </tr>
                )}
                {/* Todas as NFs da entrega, abaixo da última linha dela ("Ver NFs" do Ao vivo). */}
                {nfsDoCarro === a.id && !linhas.slice(k + 1).some((l) => l.a.id === a.id) && (
                  <tr className={s.linhaNfe} ref={menuCarro}>
                    <td colSpan={COLUNAS.length}>
                      <MenuNfe
                        nfs={[...new Set(a.notas.filter((n) => nfAbrivel(n.nfNumero, a.dataAgenda)).map((n) => n.nfNumero!))]}
                        fornecedor={a.fornecedor}
                        dataAgenda={a.dataAgenda}
                        onFechar={() => setNfsDoCarro(null)}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
        {linhas.length === 0 && <div className={s.vazio}>Nenhum agendamento com esses filtros.</div>}
      </div>
      <div className={s.rodapeTabela}>
        {linhas.length} nota(s) em {filtrados.length} agendamento(s)
        {visao === 'dia' ? ` em ${fmtData(data)}` : visao === 'proximos' ? ` a partir de ${fmtData(data)}` : visao === 'anual' ? ` de ${fmtData(umAnoAntes)} a ${fmtData(data)}` : ' em toda a base'}. Clique para marcar; clique duplo para ver os detalhes.
        {carregandoHistorico && ' Trazendo agendamentos mais antigos do banco…'}
      </div>

      <section className={s.bloco} aria-label={`Tempo por portão em ${fmtData(data)}`}>
        <h2 className="rotulo">Tempo de recebimento por portão · {fmtData(data)}</h2>
        <p className={s.rodapeTabela} style={{ marginTop: 0 }}>
          Soma só da previsão informada em cada agendamento, contra a janela útil do dia de cada portão ({fmtMin(porPortao[0]?.limite ?? 0)}). Agendamento com dois portões no local (ex.: 85/89) ocupa o tempo nos dois.
        </p>
        <div className={s.portoes}>
          {porPortao.map((o) => {
            const pct = o.limite ? o.total / o.limite : 0;
            return (
              <div key={o.portao} className={s.portao} data-estourou={o.total > o.limite}>
                <div className={s.portaoCab}>
                  <strong>{/^\d+$/.test(o.portao) ? `Portão ${o.portao}` : o.portao}</strong>
                  <span className="mono">
                    {fmtMin(o.total)} de {fmtMin(o.limite)}
                  </span>
                </div>
                <div className={s.ocupacaoBarra}>
                  <span style={{ width: `${Math.min(100, pct * 100)}%` }} />
                </div>
                <span className={s.kpiCtx}>
                  {Math.round(pct * 100)}% · {o.agendamentos.length} agendamento(s)
                  {o.compartilhados > 0 && ` · ${o.compartilhados} dividido(s) com outro portão`}
                  {o.semPrevisao > 0 && ` · ${o.semPrevisao} sem previsão`}
                  {o.total > o.limite && ` · ${fmtMin(o.total - o.limite)} acima do limite`}
                </span>
                {o.agendamentos.length > 0 && (
                  <span className={s.portaoSenhas}>
                    {o.agendamentos.map((a) => (
                      <button key={a.id} className={s.linkSenha} onClick={() => setMarcadoId(a.id)} title={`${a.fornecedor} · ${a.previsaoMin ? `${fmtMin(a.previsaoMin)} previstos` : 'sem previsão'}`}>
                        {a.senha}
                      </button>
                    ))}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {painel && (
        <div className={p.fundo} onMouseDown={(e) => e.target === e.currentTarget && setPainel(null)}>
          <aside className={`${p.painel} ${s.painelLargo}`} role="dialog" aria-modal="true">
            {(painel === 'ver' || painel === 'reagendar') && marcado ? (
              <DetalheAgendamento
                key={painel}
                a={marcado}
                hoje={hoje}
                iniciarReagendando={painel === 'reagendar'}
                podeEditar={podeEditar}
                onFechar={() => setPainel(null)}
                onEditar={() => setPainel('editar')}
                onRecebimento={irParaRecebimento}
                onSalvar={salvarDoPainel}
                onExcluir={async () => {
                  try {
                    await excluir(marcado.id);
                    setMarcadoId(null);
                    setPainel(null);
                  } catch (e) {
                    alert(e instanceof Error ? e.message : 'Erro ao excluir.');
                  }
                }}
              />
            ) : (
              <FormAgendamento
                inicial={painel === 'editar' ? marcado : null}
                cadastros={cadastros}
                hoje={hoje}
                dataPadrao={data}
                proximoId={Math.max(0, ...lista.map((x) => x.id)) + 1}
                senhasUsadas={lista.map((x) => x.senha)}
                obrigatorios={janela.obrigatorios}
                onFechar={() => setPainel(painel === 'editar' ? 'ver' : null)}
                onSalvar={async (a) => {
                  const gravado = await salvar(a);
                  // Novo agendamento fora do dia/visão atual: leva a lista para o dia dele, para aparecer marcado.
                  if (visao === 'dia' && gravado.dataAgenda !== data) setData(gravado.dataAgenda);
                  setMarcadoId(gravado.id);
                  setPainel('ver');
                }}
              />
            )}
          </aside>
        </div>
      )}
    </main>
  );
}
