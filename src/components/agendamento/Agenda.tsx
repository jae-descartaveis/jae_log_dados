'use client';

import { Add, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, DeliveryTruck, Edit, EventSchedule, Information, Printer, Search, View, WarningAlt } from '@carbon/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useMemo, useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { consumoMin, diaSemana, fmtData, fmtMin, fmtNum, linhasDeNotas, NOME_ESTADO, ocupacaoDia, ocupacaoPortoes, resumir, semBaixa, somarDias, textoBusca, type LinhaNota } from '@/lib/agendamento/regras';
import type { EstadoAgendamento } from '@/lib/agendamento/tipos';
import { useDadosAgendamento } from './DadosAgendamento';
import { DetalheAgendamento } from './DetalheAgendamento';
import { FormAgendamento } from './FormAgendamento';
import { Situacao } from './Reagendar';
import s from './agendamento.module.css';

type Visao = 'dia' | 'proximos' | 'todos';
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
  const { hoje, lista, cadastros, janela, salvar, excluir } = useDadosAgendamento();
  const router = useRouter();
  const [data, setData] = useState(hoje);
  const [visao, setVisao] = useState<Visao>('dia');
  const [busca, setBusca] = useState('');
  const [estado, setEstado] = useState<'' | EstadoAgendamento | 'sem_baixa'>('');
  const [local, setLocal] = useState('');
  const [ordem, setOrdem] = useState<{ col: Coluna; asc: boolean }>({ col: 'dataAgenda', asc: true });
  const [marcadoId, setMarcadoId] = useState<number | null>(null);
  const [painel, setPainel] = useState<'novo' | 'editar' | 'ver' | 'reagendar' | null>(null);

  // Indicadores sempre do dia escolhido, independente da visão da tabela.
  const resumo = resumir(lista.filter((a) => a.dataAgenda === data));
  // Limite de tempo de recebimento (Parâmetros → janela de recebimento).
  const ocupacao = ocupacaoDia(lista, data, janela);
  // Para marcar as linhas de qualquer dia (visões "a partir do dia" e "todos").
  const acimaPorDia = useMemo(() => {
    const dias = [...new Set(lista.map((a) => a.dataAgenda))];
    return new Set(dias.flatMap((d) => [...ocupacaoDia(lista, d, janela).acima]));
  }, [lista, janela]);
  const acimaDoDia = lista.filter((a) => ocupacao.acima.has(a.id)).sort((x, y) => x.id - y.id);
  const pctOcupacao = ocupacao.limite ? ocupacao.total / ocupacao.limite : 0;
  // Mesmo cálculo separado por portão (local "85/89" ocupa os dois), mostrado abaixo da tabela.
  const porPortao = ocupacaoPortoes(lista, data, janela, cadastros.locais);

  const { agendamentos: filtrados, linhas } = useMemo(() => {
    const termo = busca.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    const filtradas = lista.filter((a) => {
      if (visao === 'dia' && a.dataAgenda !== data) return false;
      if (visao === 'proximos' && a.dataAgenda < data) return false;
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
  }, [lista, data, visao, busca, estado, local, ordem, hoje]);

  // A marcação só vale para uma linha visível na lista.
  const marcado = filtrados.find((a) => a.id === marcadoId) ?? null;
  const podeReceber = marcado !== null && marcado.estado !== 'cancelado';

  const pendentes = lista.filter((a) => semBaixa(a, hoje));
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
          <span className={p.segmentado} style={{ marginTop: 0 }}>
            {(
              [
                ['dia', 'Diária'],
                ['proximos', 'Todas as próximas'],
                ['todos', 'Total'],
              ] as const
            ).map(([v, r]) => (
              <button key={v} aria-pressed={visao === v} onClick={() => setVisao(v)}>
                {r}
              </button>
            ))}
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
          <span className="rotulo">Tempo médio de descarga</span>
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

      {acimaDoDia.length > 0 && (
        <div className={s.avisoLimite}>
          <WarningAlt size={16} />
          <span>
            <strong>Limite do dia estourado.</strong> {acimaDoDia.length} agendamento(s) entraram depois de o tempo previsto passar de {fmtMin(ocupacao.limite)}: senha(s){' '}
            {acimaDoDia.map((a, k) => (
              <Fragment key={a.id}>
                {k > 0 && ', '}
                <button className={s.linkSenha} onClick={() => setMarcadoId(a.id)}>
                  {a.senha}
                </button>
              </Fragment>
            ))}
            . Avalie reagendar.
          </span>
        </div>
      )}

      {pendentes.length > 0 && (
        <div className={s.avisoPendente}>
          <WarningAlt size={16} />
          <span>
            <strong>{pendentes.length}</strong> agendamento(s) com o dia já passado e sem baixa. Lance o recebimento (feito no dia seguinte) ou reagende os que não chegaram.
          </span>
          <button
            className={p.botao}
            onClick={() => {
              setVisao('todos');
              setEstado('sem_baixa');
            }}
          >
            Ver pendentes
          </button>
        </div>
      )}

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

      <div className={s.tabelaCaixa}>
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
              <tr
                key={`${a.id}-${i}`}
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
                <td className={`mono ${s.doCarro}`}>{a.senha}</td>
                <td className={s.doCarro}>{fmtData(a.dataAgenda)}</td>
                <td className={`${s.fornecedor} ${s.doCarro}`} title={a.fornecedor}>
                  {a.fornecedor}
                  {a.notas.length > 1 && i === 0 && <span className={s.qtdNotas}>{a.notas.length} NFs</span>}
                </td>
                <td>{nota.tipoProduto}</td>
                <td className="mono">{nota.ordemCompra}</td>
                <td className="mono">{nota.nfNumero ?? '—'}</td>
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
            ))}
          </tbody>
        </table>
        {linhas.length === 0 && <div className={s.vazio}>Nenhum agendamento com esses filtros.</div>}
      </div>
      <div className={s.rodapeTabela}>
        {linhas.length} nota(s) em {filtrados.length} agendamento(s)
        {visao === 'dia' ? ` em ${fmtData(data)}` : visao === 'proximos' ? ` a partir de ${fmtData(data)}` : ''}. Clique para marcar; clique duplo para ver os detalhes.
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
                avisoLimite={(dataAg, previsaoMin, id) => {
                  const outros = lista.filter((x) => x.id !== id);
                  const antes = ocupacaoDia(outros, dataAg, janela);
                  const depois = antes.total + consumoMin({ previsaoMin }, janela);
                  if (depois <= antes.limite) return null;
                  return antes.total > antes.limite
                    ? `O dia ${fmtData(dataAg)} já passou do limite (${fmtMin(antes.total)} de ${fmtMin(antes.limite)}). Este agendamento entra acima do limite.`
                    : `Com este agendamento o dia ${fmtData(dataAg)} passa do limite: ${fmtMin(depois)} de ${fmtMin(antes.limite)}.`;
                }}
                senhasUsadas={lista.map((x) => x.senha)}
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
