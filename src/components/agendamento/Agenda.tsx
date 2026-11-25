'use client';

import { Add, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Information, Printer, Search } from '@carbon/icons-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { diaSemana, fmtData, fmtMoeda, fmtNum, NOME_ESTADO, resumir, somarDias, textoBusca, TOM_ESTADO } from '@/lib/agendamento/regras';
import type { Agendamento, Cadastros, EstadoAgendamento } from '@/lib/agendamento/tipos';
import { DetalheAgendamento } from './DetalheAgendamento';
import { FormAgendamento } from './FormAgendamento';
import s from './agendamento.module.css';

type Visao = 'dia' | 'proximos' | 'todos';
type Coluna = 'senha' | 'dataAgenda' | 'fornecedor' | 'tipoProduto' | 'ordemCompra' | 'nfNumero' | 'quantidade' | 'pesoKg' | 'nfValor' | 'local' | 'estado';

const COLUNAS: { id: Coluna; rotulo: string; num?: boolean }[] = [
  { id: 'senha', rotulo: 'Senha' },
  { id: 'dataAgenda', rotulo: 'Data' },
  { id: 'fornecedor', rotulo: 'Fornecedor' },
  { id: 'tipoProduto', rotulo: 'Produto' },
  { id: 'ordemCompra', rotulo: 'OC' },
  { id: 'nfNumero', rotulo: 'NF' },
  { id: 'quantidade', rotulo: 'Volumes', num: true },
  { id: 'pesoKg', rotulo: 'Peso (kg)', num: true },
  { id: 'nfValor', rotulo: 'Valor NF', num: true },
  { id: 'local', rotulo: 'Local' },
  { id: 'estado', rotulo: 'Situação' },
];

export function Situacao({ estado }: { estado: EstadoAgendamento }) {
  return (
    <span className={s.situacao} data-tom={TOM_ESTADO[estado]}>
      {NOME_ESTADO[estado]}
    </span>
  );
}

/**
 * Agenda de recebimento: substitui a tela "Agendamento" do sistema atual.
 * Uma busca única no lugar de "Pesquisar/Filtrar por coluna", indicadores do dia,
 * tabela ordenável e painel lateral para criar, ver, editar e dar baixa (recebimento).
 */
export function Agenda({ hoje, inicial, cadastros, podeEditar }: { hoje: string; inicial: Agendamento[]; cadastros: Cadastros; podeEditar: boolean }) {
  const [lista, setLista] = useState(inicial);
  const [data, setData] = useState(hoje);
  const [visao, setVisao] = useState<Visao>('dia');
  const [busca, setBusca] = useState('');
  const [estado, setEstado] = useState<'' | EstadoAgendamento>('');
  const [local, setLocal] = useState('');
  const [ordem, setOrdem] = useState<{ col: Coluna; asc: boolean }>({ col: 'dataAgenda', asc: true });
  const [painel, setPainel] = useState<{ modo: 'novo' } | { modo: 'editar'; id: number } | { modo: 'ver'; id: number } | null>(null);

  // Indicadores sempre do dia escolhido, independente da visão da tabela.
  const doDia = useMemo(() => lista.filter((a) => a.dataAgenda === data), [lista, data]);
  const resumo = resumir(doDia);

  const linhas = useMemo(() => {
    const termo = busca.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    const filtradas = lista.filter((a) => {
      if (visao === 'dia' && a.dataAgenda !== data) return false;
      if (visao === 'proximos' && a.dataAgenda < data) return false;
      if (estado && a.estado !== estado) return false;
      if (local && a.local !== local) return false;
      if (termo && !termo.split(/\s+/).every((t) => textoBusca(a).includes(t))) return false;
      return true;
    });
    const dir = ordem.asc ? 1 : -1;
    return filtradas.sort((x, y) => {
      const a = x[ordem.col] ?? '';
      const b = y[ordem.col] ?? '';
      const c = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'pt-BR', { numeric: true });
      return c * dir || x.senha.localeCompare(y.senha);
    });
  }, [lista, data, visao, busca, estado, local, ordem]);

  const selecionado = painel && painel.modo !== 'novo' ? lista.find((a) => a.id === painel.id) ?? null : null;

  const salvar = (a: Agendamento) => {
    setLista((l) => (l.some((x) => x.id === a.id) ? l.map((x) => (x.id === a.id ? a : x)) : [...l, a]));
    setPainel({ modo: 'ver', id: a.id });
  };
  const excluir = (id: number) => {
    setLista((l) => l.filter((x) => x.id !== id));
    setPainel(null);
  };

  const ordenar = (col: Coluna) => setOrdem((o) => ({ col, asc: o.col === col ? !o.asc : true }));

  return (
    <main className={s.pagina}>
      <div className={s.cabecalho}>
        <div>
          <h1 className={s.titulo}>Agenda de recebimento</h1>
          <p className={s.sub}>Cargas de fornecedores agendadas, com baixa no recebimento.</p>
        </div>
        <div className={s.acoes}>
          <Link href={`/agendamento/relatorio?data=${data}`} className={p.botao}>
            <Printer size={16} /> Agendamento diário
          </Link>
          {podeEditar && (
            <button className={p.botaoPrim} onClick={() => setPainel({ modo: 'novo' })}>
              <Add size={16} /> Novo agendamento
            </button>
          )}
        </div>
      </div>

      <div className={s.prototipo}>
        <Information size={16} /> Protótipo visual com dados fictícios. Nada do que for criado, editado ou excluído aqui é gravado.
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
                ['dia', 'Só o dia'],
                ['proximos', 'A partir do dia'],
                ['todos', 'Todos'],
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
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Fornecedor, OC, NF, senha, produto, placa..." />
          </span>
        </label>
        <label>
          <span className="rotulo">Situação</span>
          <select value={estado} onChange={(e) => setEstado(e.target.value as '' | EstadoAgendamento)}>
            <option value="">Todas</option>
            {(Object.keys(NOME_ESTADO) as EstadoAgendamento[]).map((k) => (
              <option key={k} value={k}>
                {NOME_ESTADO[k]}
              </option>
            ))}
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

      <section className={s.kpis} aria-label={`Indicadores de ${fmtData(data)}`}>
        <div className={s.kpi}>
          <span className="rotulo">Carros agendados</span>
          <div className={s.kpiValor}>{resumo.carros}</div>
          <div className={s.kpiCtx}>{fmtData(data)}</div>
        </div>
        <div className={s.kpi} data-tom="verde">
          <span className="rotulo">Recebidos</span>
          <div className={s.kpiValor}>{resumo.recebidos}</div>
          <div className={s.kpiCtx}>{resumo.carros ? `${Math.round((resumo.recebidos / resumo.carros) * 100)}% do dia` : 'sem agendamentos'}</div>
        </div>
        <div className={s.kpi} data-tom="amarelo">
          <span className="rotulo">Aguardando</span>
          <div className={s.kpiValor}>{resumo.pendentes}</div>
          <div className={s.kpiCtx}>ainda não chegaram</div>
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
          <span className="rotulo">Valor em NF</span>
          <div className={s.kpiValor}>{fmtMoeda(resumo.valor).replace(/,\d\d$/, '')}</div>
          <div className={s.kpiCtx}>só das NFs informadas</div>
        </div>
      </section>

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
            {linhas.map((a) => (
              <tr
                key={a.id}
                data-estado={a.estado}
                data-selecionado={selecionado?.id === a.id}
                onClick={() => setPainel({ modo: 'ver', id: a.id })}
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setPainel({ modo: 'ver', id: a.id })}
              >
                <td className="mono">{a.senha}</td>
                <td>{fmtData(a.dataAgenda)}</td>
                <td className={s.fornecedor} title={a.fornecedor}>
                  {a.fornecedor}
                </td>
                <td>{a.tipoProduto}</td>
                <td className="mono">{a.ordemCompra}</td>
                <td className="mono">{a.nfNumero ?? '—'}</td>
                <td data-num>{fmtNum(a.quantidade)}</td>
                <td data-num>{a.pesoKg ? fmtNum(a.pesoKg, 2) : '—'}</td>
                <td data-num>{a.nfValor !== null ? fmtNum(a.nfValor, 2) : '—'}</td>
                <td>{a.local}</td>
                <td>
                  <Situacao estado={a.estado} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {linhas.length === 0 && <div className={s.vazio}>Nenhum agendamento com esses filtros.</div>}
      </div>
      <div className={s.rodapeTabela}>
        {linhas.length} agendamento(s) na lista
        {visao === 'dia' ? ` em ${fmtData(data)}` : visao === 'proximos' ? ` a partir de ${fmtData(data)}` : ''}. Clique numa linha para ver, editar ou registrar o
        recebimento.
      </div>

      {painel && (
        <div className={p.fundo} onMouseDown={(e) => e.target === e.currentTarget && setPainel(null)}>
          <aside className={`${p.painel} ${s.painelLargo}`} role="dialog" aria-modal="true">
            {painel.modo === 'ver' && selecionado ? (
              <DetalheAgendamento
                a={selecionado}
                cadastros={cadastros}
                podeEditar={podeEditar}
                hoje={hoje}
                onFechar={() => setPainel(null)}
                onEditar={() => setPainel({ modo: 'editar', id: selecionado.id })}
                onSalvar={salvar}
                onExcluir={() => excluir(selecionado.id)}
              />
            ) : (
              <FormAgendamento
                inicial={painel.modo === 'editar' ? selecionado : null}
                cadastros={cadastros}
                hoje={hoje}
                dataPadrao={data}
                proximoId={Math.max(0, ...lista.map((x) => x.id)) + 1}
                senhasUsadas={lista.map((x) => x.senha)}
                onFechar={() => setPainel(painel.modo === 'editar' ? { modo: 'ver', id: painel.id } : null)}
                onSalvar={salvar}
              />
            )}
          </aside>
        </div>
      )}
    </main>
  );
}
