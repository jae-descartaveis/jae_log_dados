'use client';

import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Reset, Subtract } from '@carbon/icons-react';
import { useRouter } from 'next/navigation';
import { Fragment, useMemo, useState, useTransition } from 'react';
import { Ajuda } from '@/components/dashboard/ui';
import { SelecaoMultipla } from '@/components/dashboard/SelecaoMultipla';
import { SelecaoPeriodo } from '@/components/dashboard/SelecaoPeriodo';
import d from '@/components/dashboard/dashboard.module.css';
import { chaveDoPeriodo, chavesPeriodo, fmtPeriodo, juntarPeriodo, fmtData, fmtDiaSemana, fmtMes, fmtMoeda, fmtNum, fmtSemana } from '@/lib/dados/agregacoes';
import {
  comparar,
  DIMENSOES,
  INDICADORES,
  notasDoItem,
  quebrar,
  resumoLado,
  somarDias,
  type Comparacao,
  type Dimensao,
  type Formato,
  type Indicador,
  type Intervalo,
  type Lado,
  type Sentido,
  type TipoComparacao,
} from '@/lib/dados/comparativo';
import { aplicarFiltros, FILTROS_VAZIOS } from '@/lib/dados/filtros';
import type { DadosComparativo } from '@/lib/dados/fonte-banco';
import type { Devolucao } from '@/lib/dados/tipos';
import { rotuloPessoa } from '@/lib/regras/normalizacao';
import s from './comparativo.module.css';

const hojeIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const unicos = (l: string[]) => [...new Set(l.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
const fmtIntervalo = (i: Intervalo) => (i.de === i.ate ? fmtData(i.de) : `${fmtData(i.de).slice(0, 5)} a ${fmtData(i.ate)}`);

function nomePeriodo(tipo: TipoComparacao, chave: string) {
  if (tipo !== 'livre' && chavesPeriodo(chave).length > 1) return fmtPeriodo(tipo, chave);
  if (tipo === 'mes') return fmtMes(chave);
  if (tipo === 'semana') return fmtSemana(chave);
  if (tipo === 'dia') return `${fmtDiaSemana(chave)}/${chave.slice(0, 4)}`;
  const [de, ate] = chave.split('..');
  return fmtIntervalo({ de, ate });
}

// ------------------------------------------------------------------ formatação dos números
const casas = (n: number, c: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
function fmtValor(f: Formato, v: number | null) {
  if (v === null) return '—';
  if (f === 'moeda') return fmtMoeda(v);
  if (f === 'pct') return `${casas(v * 100, 1)}%`;
  return fmtNum(Math.round(v * 100) / 100);
}
function fmtDif(f: Formato, v: number | null) {
  if (v === null) return '—';
  const sinal = v > 0 ? '+' : v < 0 ? '−' : '';
  const a = Math.abs(v);
  if (f === 'moeda') return `${sinal}${fmtMoeda(a)}`;
  if (f === 'pct') return `${sinal}${casas(a * 100, 1)} p.p.`;
  return `${sinal}${fmtNum(Math.round(a * 100) / 100)}`;
}
const fmtVar = (v: number | null) => (v === null ? '' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${casas(Math.abs(v) * 100, 1)}%`);
function fmtProp(ind: Indicador, v: number | null) {
  if (v === null) return '—';
  if (ind.proporcao === 'cem_pedidos') return `${casas(v, 2)} /100 ped.`;
  return `${ind.formato === 'moeda' ? fmtMoeda(v) : casas(v, 1)} /dia`;
}

function Seta({ sentido, valor }: { sentido: Sentido; valor: number | null }) {
  if (valor === null || valor === 0) return <Subtract size={14} className={s.seta} data-sentido="igual" />;
  const Icone = valor > 0 ? ArrowUp : ArrowDown;
  return <Icone size={14} className={s.seta} data-sentido={sentido} />;
}

// ------------------------------------------------------------------ tela
export function Comparativo({ dados }: { dados: DadosComparativo }) {
  const router = useRouter();
  const [carregando, iniciar] = useTransition();
  const { tipo, chaveA, chaveB } = dados;
  const hoje = useMemo(hojeIso, []);

  const [rota, setRota] = useState<string[]>([]);
  const [motorista, setMotorista] = useState<string[]>([]);
  const [ajudante, setAjudante] = useState<string[]>([]);
  const [aberto, setAberto] = useState<string | null>(null);

  const ir = (p: { tipo?: TipoComparacao; a?: string; b?: string; igualar?: boolean }) => {
    const q = new URLSearchParams({ tipo: p.tipo ?? tipo });
    if (p.a) q.set('a', p.a);
    if (p.b) q.set('b', p.b);
    if (!(p.igualar ?? dados.igualar)) q.set('igualar', '0');
    iniciar(() => router.push(`/comparativo?${q}`, { scroll: false }));
  };

  // Filtros de rota/motorista/ajudante valem para os dois lados (mesma regra do dashboard).
  const filtrar = (l: Lado): Lado => {
    const r = aplicarFiltros({ entregas: l.fe, devolucoes: l.fd }, { ...FILTROS_VAZIOS, rota, motorista, ajudante });
    return { ...l, fe: r.fe, fd: r.fd };
  };
  const A = useMemo(() => filtrar(dados.A), [dados.A, rota, motorista, ajudante]); // eslint-disable-line react-hooks/exhaustive-deps
  const B = useMemo(() => filtrar(dados.B), [dados.B, rota, motorista, ajudante]); // eslint-disable-line react-hooks/exhaustive-deps
  const linhas = useMemo(() => INDICADORES.map((ind) => ({ ind, c: comparar(ind, A, B, hoje) })), [A, B, hoje]);

  const opcoes = useMemo(() => {
    const todasE = [...dados.A.fe, ...dados.B.fe];
    const diasOp = dados.datas.filter((x) => x.operacoes > 0).map((x) => x.data);
    return {
      periodos:
        tipo === 'dia' ? [...diasOp].reverse() : tipo === 'livre' ? [] : unicos(dados.datas.map((x) => chaveDoPeriodo(tipo, x.data))).reverse(),
      rotas: unicos([...todasE.map((e) => e.rota), ...dados.A.fd.map((x) => x.rota), ...dados.B.fd.map((x) => x.rota)]),
      motoristas: unicos(todasE.map((e) => rotuloPessoa(e.motorista, e.transportadoras.motorista))),
      ajudantes: unicos(todasE.flatMap((e) => [rotuloPessoa(e.ajudante, e.transportadoras.ajudante), rotuloPessoa(e.ajudante2, e.transportadoras.ajudante2)])),
      primeiro: dados.datas[0]?.data ?? '',
    };
  }, [dados, tipo]);

  const nomeA = nomePeriodo(tipo, chaveA);
  const nomeB = nomePeriodo(tipo, chaveB);
  const resA = resumoLado(A);
  const resB = resumoLado(B);
  const filtrado = rota.length + motorista.length + ajudante.length > 0;

  return (
    <>
      <div className={d.filtros}>
        <div className={d.campo}>
          <span className="rotulo">Comparar</span>
          <div className={d.segmentado} role="group">
            {(['mes', 'semana', 'dia', 'livre'] as TipoComparacao[]).map((t) => (
              <button key={t} aria-pressed={tipo === t} onClick={() => ir({ tipo: t })} disabled={carregando}>
                {{ mes: 'Meses', semana: 'Semanas', dia: 'Dias', livre: 'Intervalo livre' }[t]}
              </button>
            ))}
          </div>
        </div>

        {tipo === 'livre' ? (
          <>
            <Livre rotulo="Período A" chave={chaveA} min={opcoes.primeiro} max={dados.ultimoDia} mudar={(a) => ir({ a, b: chaveB })} />
            <Livre rotulo="Período B" chave={chaveB} min={opcoes.primeiro} max={dados.ultimoDia} mudar={(b) => ir({ a: chaveA, b })} />
          </>
        ) : (
          <>
            <SelecaoPeriodo
              rotulo="Período A"
              tipo={tipo}
              valor={chavesPeriodo(chaveA)}
              opcoes={opcoes.periodos}
              formatar={(k) => nomePeriodo(tipo, k)}
              resumo={nomeA}
              aplicar={(l) => ir({ a: juntarPeriodo(l), b: chaveB })}
              desabilitado={carregando}
            />
            <span className={s.x}>×</span>
            <SelecaoPeriodo
              rotulo="Período B"
              tipo={tipo}
              valor={chavesPeriodo(chaveB)}
              opcoes={opcoes.periodos}
              formatar={(k) => nomePeriodo(tipo, k)}
              resumo={nomeB}
              aplicar={(l) => ir({ a: chaveA, b: juntarPeriodo(l) })}
              desabilitado={carregando}
            />
          </>
        )}

        <div className={`${d.campo} ${s.campoLargo}`}>
          <span className="rotulo">Atalhos</span>
          <div className={s.atalhos}>
            <button className={d.botao} onClick={() => ir({ tipo: 'mes' })}>Mês × anterior</button>
            <button className={d.botao} onClick={() => ir({ tipo: 'semana' })}>Semana × anterior</button>
            <button className={d.botao} onClick={() => ir({ tipo: 'dia', a: somarDias(dados.ultimoDia, -7), b: dados.ultimoDia })} title="Último dia com operação × o mesmo dia da semana anterior">
              Dia × semana passada
            </button>
          </div>
        </div>

        <span className={d.sep} />
        <SelecaoMultipla rotulo="Rota" valor={rota} mudar={setRota} opcoes={opcoes.rotas} />
        <SelecaoMultipla rotulo="Motorista" valor={motorista} mudar={setMotorista} opcoes={opcoes.motoristas} />
        <SelecaoMultipla rotulo="Ajudante" valor={ajudante} mudar={setAjudante} opcoes={opcoes.ajudantes} />
        {filtrado && (
          <button className={d.botao} onClick={() => (setRota([]), setMotorista([]), setAjudante([]))}>
            <Reset size={16} /> Limpar
          </button>
        )}
      </div>

      <main className={d.conteudo} style={carregando ? { opacity: 0.5, pointerEvents: 'none' } : undefined} aria-busy={carregando}>
        {dados.igualado && (
          <div className={s.aviso}>
            <span>
              <strong>Período em andamento</strong> (dados até {fmtData(dados.ultimoDia)}): comparando o mesmo intervalo dos dois lados,{' '}
              <strong>{fmtIntervalo(dados.A.intervalo)}</strong> × <strong>{fmtIntervalo(dados.B.intervalo)}</strong>.
            </span>
            <button className={d.botao} onClick={() => ir({ a: chaveA, b: chaveB, igualar: false })}>
              Comparar os períodos inteiros
            </button>
          </div>
        )}
        {!dados.igualar && (
          <div className={s.avisoNeutro}>
            Comparando os períodos inteiros, mesmo que um esteja em andamento. Use a coluna <strong>Proporcional</strong> para comparar.{' '}
            <button className={d.botao} onClick={() => ir({ a: chaveA, b: chaveB, igualar: true })}>
              Voltar ao mesmo intervalo
            </button>
          </div>
        )}

        <div className={s.lados}>
          {[
            { letra: 'A', nome: nomeA, i: dados.A.intervalo, r: resA },
            { letra: 'B', nome: nomeB, i: dados.B.intervalo, r: resB },
          ].map((x) => (
            <div key={x.letra} className={s.lado} data-lado={x.letra}>
              <span className={s.letra}>{x.letra}</span>
              <div>
                <strong>{x.nome}</strong>
                <span>
                  {fmtIntervalo(x.i)} · {x.r.diasOperacao} dia(s) de operação · {fmtNum(x.r.operacoes)} operações · {fmtNum(x.r.devolucoes)} devoluções
                </span>
              </div>
            </div>
          ))}
        </div>

        <section className={d.painel}>
          <div className={s.cabTabela}>
            <h2 className="rotulo">Indicadores {filtrado && '(com filtro)'}</h2>
            <span className={s.dica}>Clique num indicador para ver o que explica a diferença.</span>
          </div>
          <div className={s.rolagem}>
            <table className={s.tabela}>
              <thead>
                <tr>
                  <th>Indicador</th>
                  <th data-num>A · {nomeA}</th>
                  <th data-num>B · {nomeB}</th>
                  <th data-num>Diferença</th>
                  <th data-num>Variação</th>
                  <th data-num>
                    Proporcional A → B
                    <Ajuda texto="Total dividido pelos dias de operação, ou a cada 100 pedidos. Serve para comparar períodos de tamanhos diferentes." />
                  </th>
                </tr>
              </thead>
              <tbody>
                {(['Operação', 'Devoluções'] as const).map((grupo) => (
                  <Fragment key={grupo}>
                    <tr className={s.grupo}>
                      <td colSpan={6}>{grupo}</td>
                    </tr>
                    {linhas
                      .filter((l) => l.ind.grupo === grupo)
                      .map(({ ind, c }) => (
                        <Fragment key={ind.id}>
                          <Linha ind={ind} c={c} aberto={aberto === ind.id} alternar={() => setAberto(aberto === ind.id ? null : ind.id)} />
                          {aberto === ind.id && (
                            <tr className={s.expansao}>
                              <td colSpan={6}>
                                <Quebra ind={ind} A={A} B={B} hoje={hoje} nomeA={nomeA} nomeB={nomeB} />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </>
  );
}

function Linha({ ind, c, aberto, alternar }: { ind: Indicador; c: Comparacao; aberto: boolean; alternar: () => void }) {
  return (
    <tr className={s.linha} data-aberto={aberto} onClick={alternar}>
      <td>
        <span className={s.nomeInd}>
          {aberto ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          {ind.rotulo}
          <span onClick={(e) => e.stopPropagation()}>
            <Ajuda texto={ind.ajuda} />
          </span>
        </span>
      </td>
      <td data-num>{fmtValor(ind.formato, c.a)}</td>
      <td data-num>{fmtValor(ind.formato, c.b)}</td>
      <td data-num data-sentido={c.sentido}>
        <span className={s.dif}>
          <Seta sentido={c.sentido} valor={c.diferenca} />
          {fmtDif(ind.formato, c.diferenca)}
        </span>
      </td>
      <td data-num data-sentido={c.sentido}>
        {fmtVar(c.variacao)}
      </td>
      <td data-num data-sentido={c.sentidoProp}>
        {ind.proporcao ? (
          <span className={s.prop}>
            {fmtProp(ind, c.propA)} → {fmtProp(ind, c.propB)}
            {c.variacaoProp !== null && <strong> ({fmtVar(c.variacaoProp)})</strong>}
          </span>
        ) : (
          <span className={s.semProp}>—</span>
        )}
      </td>
    </tr>
  );
}

// ------------------------------------------------------------------ "o que explica a diferença"
function Quebra({ ind, A, B, hoje, nomeA, nomeB }: { ind: Indicador; A: Lado; B: Lado; hoje: string; nomeA: string; nomeB: string }) {
  const dims = DIMENSOES[ind.fonte];
  const [dim, setDim] = useState<Dimensao>(dims[0].id);
  const [todos, setTodos] = useState(false);
  const [item, setItem] = useState<string | null>(null);
  const itens = useMemo(() => quebrar(ind, dim, A, B, hoje), [ind, dim, A, B, hoje]);
  const maxDif = Math.max(1e-9, ...itens.map((x) => Math.abs(x.diferenca ?? 0)));
  const visiveis = todos ? itens : itens.slice(0, 15);
  const temNotas = ind.fonte === 'devolucoes';

  return (
    <div className={s.quebra}>
      <div className={s.quebraCab}>
        <strong>O que explica a diferença em {ind.rotulo.toLowerCase()}</strong>
        <div className={s.dims} role="group" aria-label="Quebrar por">
          {dims.map((x) => (
            <button key={x.id} aria-pressed={dim === x.id} onClick={() => (setDim(x.id), setItem(null))}>
              {x.rotulo}
            </button>
          ))}
        </div>
      </div>
      {!itens.length ? (
        <div className={d.vazio}>Sem dados nos dois períodos.</div>
      ) : (
        <table className={s.tabelaQuebra}>
          <thead>
            <tr>
              <th>{dims.find((x) => x.id === dim)!.rotulo}</th>
              <th data-num>A · {nomeA}</th>
              <th data-num>B · {nomeB}</th>
              <th data-num>Diferença</th>
              <th className={s.colBarra}>Peso na diferença</th>
              <th data-num>{ind.fonte === 'devolucoes' ? 'Ocorrências' : 'Pedidos'}</th>
            </tr>
          </thead>
          <tbody>
            {visiveis.map((x) => {
              const abertoItem = temNotas && item === x.chave;
              const largura = `${(Math.abs(x.diferenca ?? 0) / maxDif) * 50}%`;
              return (
                <Fragment key={x.chave}>
                  <tr className={temNotas ? s.linhaClicavel : undefined} onClick={temNotas ? () => setItem(abertoItem ? null : x.chave) : undefined}>
                    <td className={s.nomeItem} title={x.chave}>
                      {temNotas && (abertoItem ? <ChevronDown size={12} /> : <ChevronRight size={12} />)}
                      {x.chave}
                    </td>
                    <td data-num>{fmtValor(ind.formato, x.a)}</td>
                    <td data-num>{fmtValor(ind.formato, x.b)}</td>
                    <td data-num data-sentido={x.sentido}>
                      {fmtDif(ind.formato, x.diferenca)}
                    </td>
                    <td className={s.colBarra}>
                      <span className={s.eixo}>
                        <span
                          className={s.barraDif}
                          data-sentido={x.sentido}
                          style={(x.diferenca ?? 0) >= 0 ? { left: '50%', width: largura } : { right: '50%', width: largura }}
                        />
                      </span>
                    </td>
                    <td data-num>{fmtNum(x.volume)}</td>
                  </tr>
                  {abertoItem && (
                    <tr>
                      <td colSpan={6} className={s.notasCelula}>
                        <Notas {...notasDoItem(ind, dim, x.chave, A, B)} nomeA={nomeA} nomeB={nomeB} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
      {itens.length > 15 && (
        <button className={d.expandir} onClick={() => setTodos(!todos)}>
          {todos ? 'Mostrar os 15 maiores' : `Ver todos (${itens.length})`}
        </button>
      )}
    </div>
  );
}

function Notas({ a, b, nomeA, nomeB }: { a: Devolucao[]; b: Devolucao[]; nomeA: string; nomeB: string }) {
  return (
    <div className={s.notas}>
      {[
        { nome: `A · ${nomeA}`, l: a },
        { nome: `B · ${nomeB}`, l: b },
      ].map((x) => (
        <div key={x.nome}>
          <h4 className="rotulo">
            {x.nome} ({x.l.length})
          </h4>
          {!x.l.length ? (
            <p className={s.semNotas}>Nenhuma nota.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>NF</th>
                  <th>Cliente</th>
                  <th>Rota</th>
                  <th>Motivo</th>
                  <th>Tratativa</th>
                  <th data-num>Valor</th>
                </tr>
              </thead>
              <tbody>
                {[...x.l]
                  .sort((p, q) => q.valor - p.valor)
                  .map((n, i) => (
                    <tr key={`${n.data}-${n.nf}-${i}`}>
                      <td>{fmtData(n.data)}</td>
                      <td className="mono">{n.nf}</td>
                      <td>{n.cliente}</td>
                      <td>{n.rota}</td>
                      <td>{n.motivo}</td>
                      <td data-trat={n.tratativa}>{n.tratativa}</td>
                      <td data-num>{fmtMoeda(n.valor)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ seletores de período

function Livre(props: { rotulo: string; chave: string; min: string; max: string; mudar: (v: string) => void }) {
  const [de0, ate0] = props.chave.split('..');
  const [de, setDe] = useState(de0);
  const [ate, setAte] = useState(ate0);
  const mudou = de !== de0 || ate !== ate0;
  return (
    <div className={d.campo}>
      <span className="rotulo">{props.rotulo}</span>
      <div className={s.livre}>
        <input type="date" value={de} min={props.min} max={props.max} onChange={(e) => setDe(e.target.value)} />
        <span>a</span>
        <input type="date" value={ate} min={props.min} max={props.max} onChange={(e) => setAte(e.target.value)} />
        {mudou && de && ate && (
          <button className={d.botaoPrim} onClick={() => props.mudar(`${de}..${ate}`)}>
            Aplicar
          </button>
        )}
      </div>
    </div>
  );
}
