'use client';

/**
 * COMPARATIVO (item 52; revisão de 24/11/2026, item 70):
 *  - nada é carregado até escolher os períodos e os indicadores (botão "Comparar");
 *  - indicadores de operação, devoluções, vales, financeiro e equipe;
 *  - ao lado do valor de B, seta verde/vermelha (melhor/pior) e a diferença entre parênteses, na mesma cor;
 *  - gráficos sobrepostos de A e B para ver a variação ao longo do período.
 */
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Edit, Reset, Subtract } from '@carbon/icons-react';
import { useRouter } from 'next/navigation';
import { Fragment, useMemo, useState, useTransition } from 'react';
import { GraficoSobreposto } from '@/components/monitoramento/dashboard/Graficos';
import { Ajuda } from '@/components/monitoramento/dashboard/ui';
import { SelecaoMultipla } from '@/components/monitoramento/dashboard/SelecaoMultipla';
import { SelecaoPeriodo } from '@/components/comum/SelecaoPeriodo';
import d from '@/components/monitoramento/dashboard/dashboard.module.css';
import { chaveDoPeriodo, chavesPeriodo, fmtPeriodo, juntarPeriodo, fmtData, fmtDiaSemana, fmtMes, fmtMoeda, fmtNum, fmtSemana } from '@/lib/monitoramento/dados/agregacoes';
import {
  chavesPadrao,
  comparar,
  DIMENSOES,
  GRUPOS,
  INDICADORES,
  indicadoresDe,
  notasDoItem,
  PRINCIPAIS,
  quebrar,
  resumoLado,
  serieDiaria,
  somarDias,
  type Comparacao,
  type Dimensao,
  type Formato,
  type Indicador,
  type Intervalo,
  type Lado,
  type Sentido,
  type TipoComparacao,
} from '@/lib/monitoramento/dados/comparativo';
import { aplicarFiltros, FILTROS_VAZIOS } from '@/lib/monitoramento/dados/filtros';
import type { DadosComparativo } from '@/lib/monitoramento/dados/fonte-banco';
import type { Devolucao } from '@/lib/monitoramento/dados/tipos';
import { rotuloPessoa } from '@/lib/monitoramento/regras/normalizacao';
import s from './comparativo.module.css';

const hojeIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const unicos = (l: string[]) => [...new Set(l.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
const fmtIntervalo = (i: Intervalo) => (i.de === i.ate ? fmtData(i.de) : `${fmtData(i.de).slice(0, 5)} a ${fmtData(i.ate)}`);
const ROTULO_TIPO: Record<TipoComparacao, string> = { mes: 'Meses', semana: 'Semanas', dia: 'Dias', livre: 'Intervalo livre' };

function nomePeriodo(tipo: TipoComparacao, chave: string) {
  if (!chave) return '—';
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
  const diasOp = useMemo(() => dados.datas.filter((x) => x.operacoes > 0).map((x) => x.data), [dados.datas]);

  // Escolha (só vai para o servidor no "Comparar").
  const [tipo, setTipo] = useState<TipoComparacao>(dados.tipo);
  const [chaveA, setA] = useState(dados.chaveA);
  const [chaveB, setB] = useState(dados.chaveB);
  const [inds, setInds] = useState<string[]>(dados.indicadores);
  const [configurando, setConfigurando] = useState(!dados.carregado);

  const trocarTipo = (t: TipoComparacao) => {
    setTipo(t);
    const [a, b] = chavesPadrao(t, dados.ultimoDia, diasOp);
    setA(a);
    setB(b);
  };
  const pronto = !!(chaveA && chaveB && inds.length);
  const enviar = (igualar = dados.igualar) => {
    if (!pronto) return;
    const q = new URLSearchParams({ tipo, a: chaveA, b: chaveB, ind: inds.join(',') });
    if (!igualar) q.set('igualar', '0');
    iniciar(() => router.push(`/comparativo?${q}`, { scroll: false }));
  };

  const periodos = useMemo(
    () => (tipo === 'dia' ? [...diasOp].reverse() : tipo === 'livre' ? [] : unicos(dados.datas.map((x) => chaveDoPeriodo(tipo, x.data))).reverse()),
    [tipo, diasOp, dados.datas],
  );
  const atalho = (t: TipoComparacao, a: string, b: string) => {
    setTipo(t);
    setA(a);
    setB(b);
  };
  const mesB = chaveDoPeriodo('mes', dados.ultimoDia || '2026-01-01');

  return (
    <>
      {configurando ? (
        <section className={s.config} aria-busy={carregando}>
          <div className={s.passo}>
            <span className={s.passoNum}>1</span>
            <div className={s.passoCorpo}>
              <span className="rotulo">Tipo de comparação</span>
              <div className={d.segmentado} role="group">
                {(['mes', 'semana', 'dia', 'livre'] as TipoComparacao[]).map((t) => (
                  <button key={t} aria-pressed={tipo === t} onClick={() => trocarTipo(t)}>
                    {ROTULO_TIPO[t]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className={s.passo}>
            <span className={s.passoNum}>2</span>
            <div className={s.passoCorpo}>
              <span className="rotulo">Períodos</span>
              <div className={s.periodos}>
                {(['A', 'B'] as const).map((L) => {
                  const chave = L === 'A' ? chaveA : chaveB;
                  const mudar = L === 'A' ? setA : setB;
                  return (
                    <Fragment key={L}>
                      {L === 'B' && <span className={s.x}>×</span>}
                      <div className={s.periodo} data-lado={L}>
                        <span className={s.letra}>{L}</span>
                        {tipo === 'livre' ? (
                          <Livre chave={chave} min={dados.datas[0]?.data ?? ''} max={dados.ultimoDia} mudar={mudar} />
                        ) : (
                          <SelecaoPeriodo
                            rotulo={`Período ${L}`}
                            tipo={tipo}
                            valor={chavesPeriodo(chave)}
                            opcoes={periodos}
                            formatar={(k) => nomePeriodo(tipo, k)}
                            resumo={nomePeriodo(tipo, chave)}
                            aplicar={(l) => mudar(juntarPeriodo(l))}
                          />
                        )}
                      </div>
                    </Fragment>
                  );
                })}
              </div>
              <div className={s.atalhos}>
                <span className={s.dica}>Atalhos:</span>
                <button className={s.chip} onClick={() => atalho('mes', ...chavesPadrao('mes', dados.ultimoDia, diasOp))}>Mês × anterior</button>
                <button className={s.chip} onClick={() => atalho('mes', `${Number(mesB.slice(0, 4)) - 1}${mesB.slice(4)}`, mesB)}>Mês × mesmo mês do ano passado</button>
                <button className={s.chip} onClick={() => atalho('semana', ...chavesPadrao('semana', dados.ultimoDia, diasOp))}>Semana × anterior</button>
                <button className={s.chip} onClick={() => atalho('dia', somarDias(dados.ultimoDia, -7), dados.ultimoDia)} title="Último dia com operação × o mesmo dia da semana anterior">
                  Dia × semana passada
                </button>
              </div>
            </div>
          </div>

          <div className={s.passo}>
            <span className={s.passoNum}>3</span>
            <div className={s.passoCorpo}>
              <div className={s.indCab}>
                <span className="rotulo">Indicadores ({inds.length} escolhido(s))</span>
                <button className={s.chip} onClick={() => setInds(PRINCIPAIS)}>Principais</button>
                <button className={s.chip} onClick={() => setInds(INDICADORES.map((x) => x.id))}>Todos</button>
                {inds.length > 0 && (
                  <button className={s.chip} onClick={() => setInds([])}>
                    Limpar
                  </button>
                )}
              </div>
              <div className={s.grupos}>
                {GRUPOS.map((g) => {
                  const doGrupo = INDICADORES.filter((x) => x.grupo === g);
                  const todos = doGrupo.every((x) => inds.includes(x.id));
                  return (
                    <div key={g} className={s.grupoInd}>
                      <button
                        className={s.grupoNome}
                        aria-pressed={todos}
                        onClick={() => setInds(todos ? inds.filter((id) => !doGrupo.some((x) => x.id === id)) : unicos([...inds, ...doGrupo.map((x) => x.id)]))}
                        title={todos ? 'Tirar todos do grupo' : 'Escolher todos do grupo'}
                      >
                        {g}
                      </button>
                      {doGrupo.map((x) => (
                        <button
                          key={x.id}
                          className={s.indChip}
                          aria-pressed={inds.includes(x.id)}
                          onClick={() => setInds(inds.includes(x.id) ? inds.filter((id) => id !== x.id) : [...inds, x.id])}
                          title={x.ajuda}
                        >
                          {x.rotulo}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className={s.configRodape}>
            <span className={s.dica}>
              {pronto
                ? `${nomePeriodo(tipo, chaveA)} × ${nomePeriodo(tipo, chaveB)} · ${inds.length} indicador(es)`
                : 'Escolha os dois períodos e ao menos um indicador.'}
            </span>
            {dados.carregado && (
              <button className={d.botao} onClick={() => setConfigurando(false)}>
                Cancelar
              </button>
            )}
            <button className={d.botaoPrim} disabled={!pronto || carregando} onClick={() => enviar()}>
              {carregando ? 'Carregando...' : 'Comparar'}
            </button>
          </div>
        </section>
      ) : (
        <div className={s.resumoBar}>
          <span className={s.letraMini} data-lado="A">A</span>
          <strong>{nomePeriodo(dados.tipo, dados.chaveA)}</strong>
          <span className={s.dica}>×</span>
          <span className={s.letraMini} data-lado="B">B</span>
          <strong>{nomePeriodo(dados.tipo, dados.chaveB)}</strong>
          <span className={s.dica}>· {dados.indicadores.length} indicador(es)</span>
          <button className={d.botao} onClick={() => setConfigurando(true)}>
            <Edit size={16} /> Alterar comparação
          </button>
        </div>
      )}

      {dados.carregado ? (
        <Resultado key={`${dados.tipo}|${dados.chaveA}|${dados.chaveB}|${dados.indicadores.join(',')}`} dados={dados} carregando={carregando} enviar={enviar} />
      ) : (
        <main className={d.conteudo}>
          <div className={s.esperando}>
            <strong>Nada carregado ainda.</strong> Escolha o tipo, os dois períodos e os indicadores acima e clique em <strong>Comparar</strong>. Só então os dados são buscados.
          </div>
        </main>
      )}
    </>
  );
}

// ------------------------------------------------------------------ resultado
function Resultado({ dados, carregando, enviar }: { dados: DadosComparativo; carregando: boolean; enviar: (igualar?: boolean) => void }) {
  const { tipo, chaveA, chaveB } = dados;
  const hoje = useMemo(hojeIso, []);
  const [rota, setRota] = useState<string[]>([]);
  const [motorista, setMotorista] = useState<string[]>([]);
  const [ajudante, setAjudante] = useState<string[]>([]);
  const [aberto, setAberto] = useState<string | null>(null);

  // Filtros de rota/motorista/ajudante valem para os dois lados (mesma regra do dashboard).
  const filtrar = (l: Lado): Lado => {
    const r = aplicarFiltros({ entregas: l.fe, devolucoes: l.fd }, { ...FILTROS_VAZIOS, rota, motorista, ajudante });
    return { ...l, fe: r.fe, fd: r.fd };
  };
  const A = useMemo(() => filtrar(dados.A), [dados.A, rota, motorista, ajudante]); // eslint-disable-line react-hooks/exhaustive-deps
  const B = useMemo(() => filtrar(dados.B), [dados.B, rota, motorista, ajudante]); // eslint-disable-line react-hooks/exhaustive-deps
  const escolhidos = useMemo(() => indicadoresDe(dados.indicadores), [dados.indicadores]);
  const linhas = useMemo(() => escolhidos.map((ind) => ({ ind, c: comparar(ind, A, B, hoje, dados.ultimoDia) })), [escolhidos, A, B, hoje, dados.ultimoDia]);

  const opcoes = useMemo(() => {
    const todasE = [...dados.A.fe, ...dados.B.fe];
    return {
      rotas: unicos([...todasE.map((e) => e.rota), ...dados.A.fd.map((x) => x.rota), ...dados.B.fd.map((x) => x.rota)]),
      motoristas: unicos(todasE.map((e) => rotuloPessoa(e.motorista, e.transportadoras.motorista))),
      ajudantes: unicos(todasE.flatMap((e) => [rotuloPessoa(e.ajudante, e.transportadoras.ajudante), rotuloPessoa(e.ajudante2, e.transportadoras.ajudante2)])),
    };
  }, [dados]);

  const nomeA = nomePeriodo(tipo, chaveA);
  const nomeB = nomePeriodo(tipo, chaveB);
  const resA = resumoLado(A, dados.ultimoDia);
  const resB = resumoLado(B, dados.ultimoDia);
  const filtrado = rota.length + motorista.length + ajudante.length > 0;
  const grupos = GRUPOS.filter((g) => escolhidos.some((x) => x.grupo === g));

  return (
    <main className={d.conteudo} style={carregando ? { opacity: 0.5, pointerEvents: 'none' } : undefined} aria-busy={carregando}>
      <div className={s.filtrosResultado}>
        <span className="rotulo">Filtrar os dois lados</span>
        <SelecaoMultipla rotulo="Rota" valor={rota} mudar={setRota} opcoes={opcoes.rotas} />
        <SelecaoMultipla rotulo="Motorista" valor={motorista} mudar={setMotorista} opcoes={opcoes.motoristas} />
        <SelecaoMultipla rotulo="Ajudante" valor={ajudante} mudar={setAjudante} opcoes={opcoes.ajudantes} />
        {filtrado && (
          <button className={d.botao} onClick={() => (setRota([]), setMotorista([]), setAjudante([]))}>
            <Reset size={16} /> Limpar
          </button>
        )}
      </div>

      {dados.igualado && (
        <div className={s.aviso}>
          <span>
            <strong>Período em andamento</strong> (dados até {fmtData(dados.ultimoDia)}): comparando o mesmo intervalo dos dois lados,{' '}
            <strong>{fmtIntervalo(dados.A.intervalo)}</strong> × <strong>{fmtIntervalo(dados.B.intervalo)}</strong>.
          </span>
          <button className={d.botao} onClick={() => enviar(false)}>
            Comparar os períodos inteiros
          </button>
        </div>
      )}
      {!dados.igualar && (
        <div className={s.avisoNeutro}>
          Comparando os períodos inteiros, mesmo que um esteja em andamento. Use a coluna <strong>Proporcional</strong> para comparar.{' '}
          <button className={d.botao} onClick={() => enviar(true)}>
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
                {fmtIntervalo(x.i)} · {x.r.diasCorridos} dia(s) corrido(s), {x.r.diasOperacao} com operação · {fmtNum(x.r.operacoes)} operações · {fmtNum(x.r.devolucoes)} devoluções
              </span>
            </div>
          </div>
        ))}
      </div>

      <section className={d.painel}>
        <div className={s.cabTabela}>
          <h2 className="rotulo">Indicadores {filtrado && '(com filtro)'}</h2>
          <span className={s.dica}>Seta e diferença em verde = melhorou; vermelho = piorou; cinza = só informa. Clique num indicador para ver o que explica a diferença.</span>
        </div>
        <div className={s.rolagem}>
          <table className={s.tabela}>
            <thead>
              <tr>
                <th>Indicador</th>
                <th data-num>A · {nomeA}</th>
                <th data-num>B · {nomeB}</th>
                <th data-num>
                  Proporcional A → B
                  <Ajuda texto="Total dividido pelos dias corridos do período (até o último dia com dados), ou a cada 100 pedidos. Dias sem operação contam: período com menos dias de operação aparece em baixa. Passe o mouse no valor para ver a conta." />
                </th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((grupo) => (
                <Fragment key={grupo}>
                  <tr className={s.grupo}>
                    <td colSpan={4}>{grupo}</td>
                  </tr>
                  {linhas
                    .filter((l) => l.ind.grupo === grupo)
                    .map(({ ind, c }) => (
                      <Fragment key={ind.id}>
                        <Linha ind={ind} c={c} ma={resA} mb={resB} aberto={aberto === ind.id} alternar={() => setAberto(aberto === ind.id ? null : ind.id)} />
                        {aberto === ind.id && (
                          <tr className={s.expansao}>
                            <td colSpan={4}>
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

      <Graficos escolhidos={escolhidos} A={A} B={B} tipo={tipo} hoje={hoje} nomeA={nomeA} nomeB={nomeB} />
    </main>
  );
}

/** Conta do proporcional, para o title: "8.200 ÷ 25 dias corridos" ou "120 ÷ 8.200 pedidos × 100". */
function contaProp(ind: Indicador, v: number | null, m: { diasCorridos: number; pedidos: number }) {
  if (v === null) return '—';
  const total = ind.formato === 'moeda' ? fmtMoeda(v) : fmtNum(v);
  return ind.proporcao === 'cem_pedidos' ? `${total} ÷ ${fmtNum(m.pedidos)} pedidos × 100` : `${total} ÷ ${m.diasCorridos} dias corridos`;
}

function Linha({ ind, c, ma, mb, aberto, alternar }: { ind: Indicador; c: Comparacao; ma: { diasCorridos: number; pedidos: number }; mb: { diasCorridos: number; pedidos: number }; aberto: boolean; alternar: () => void }) {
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
      <td data-num>
        <span className={s.valorB}>
          {fmtValor(ind.formato, c.b)}
          <span className={s.dif} data-sentido={c.sentido}>
            <Seta sentido={c.sentido} valor={c.diferenca} />({fmtDif(ind.formato, c.diferenca)}
            {c.variacao !== null && ` · ${fmtVar(c.variacao)}`})
          </span>
        </span>
      </td>
      <td data-num>
        {ind.proporcao ? (
          <span className={s.prop} title={ind.formato === 'pct' ? undefined : `A: ${contaProp(ind, c.a, ma)}
B: ${contaProp(ind, c.b, mb)}`}>
            {fmtProp(ind, c.propA)} → {fmtProp(ind, c.propB)}
            {c.variacaoProp !== null && (
              <span className={s.dif} data-sentido={c.sentidoProp}>
                <Seta sentido={c.sentidoProp} valor={c.variacaoProp} />({fmtVar(c.variacaoProp)})
              </span>
            )}
          </span>
        ) : (
          <span className={s.semProp}>—</span>
        )}
      </td>
    </tr>
  );
}

// ------------------------------------------------------------------ gráficos sobrepostos
const SEMANA = ['', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
/** Posição do dia no eixo comum de A e B: dia do mês, dia da semana ou ordem do dia de operação. */
function eixoComum(tipo: TipoComparacao) {
  if (tipo === 'mes') return { chave: (d: string) => Number(d.slice(8, 10)), rotulo: (n: number) => `dia ${n}` };
  if (tipo === 'semana') return { chave: (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay() || 7, rotulo: (n: number) => SEMANA[n] };
  return null; // por ordem do dia de operação
}

function Graficos(props: { escolhidos: Indicador[]; A: Lado; B: Lado; tipo: TipoComparacao; hoje: string; nomeA: string; nomeB: string }) {
  const { escolhidos, A, B, tipo, hoje, nomeA, nomeB } = props;
  const [ver, setVer] = useState<string[]>(escolhidos.slice(0, 4).map((x) => x.id));
  const diasA = new Set(A.fe.map((e) => e.data)).size;
  const diasB = new Set(B.fe.map((e) => e.data)).size;
  const noTempo = diasA > 1 && diasB > 1;
  return (
    <section className={d.painel}>
      <div className={s.cabTabela}>
        <h2 className="rotulo">Gráficos sobrepostos</h2>
        <span className={s.dica}>
          {noTempo
            ? `A (cinza) e B (teal) no mesmo eixo: ${tipo === 'mes' ? 'dia do mês' : tipo === 'semana' ? 'dia da semana' : 'ordem do dia de operação'}.`
            : 'Períodos de um dia: A e B lado a lado por rota (as 12 de maior volume).'}
        </span>
      </div>
      <div className={s.verGraficos}>
        {escolhidos.map((x) => (
          <button key={x.id} className={s.indChip} aria-pressed={ver.includes(x.id)} onClick={() => setVer(ver.includes(x.id) ? ver.filter((id) => id !== x.id) : [...ver, x.id])}>
            {x.rotulo}
          </button>
        ))}
      </div>
      <div className={s.graficos}>
        {escolhidos
          .filter((x) => ver.includes(x.id))
          .map((ind) => (
            <div key={ind.id} className={s.graficoCel}>
              <strong>{ind.rotulo}</strong>
              {noTempo ? <GraficoTempo ind={ind} A={A} B={B} tipo={tipo} hoje={hoje} nomeA={nomeA} nomeB={nomeB} /> : <GraficoRotas ind={ind} A={A} B={B} hoje={hoje} nomeA={nomeA} nomeB={nomeB} />}
            </div>
          ))}
      </div>
      {!ver.length && <div className={d.vazio}>Escolha acima os indicadores que quer ver no gráfico.</div>}
    </section>
  );
}

function GraficoTempo({ ind, A, B, tipo, hoje, nomeA, nomeB }: { ind: Indicador; A: Lado; B: Lado; tipo: TipoComparacao; hoje: string; nomeA: string; nomeB: string }) {
  const dados = useMemo(() => {
    const eixo = eixoComum(tipo);
    const sa = serieDiaria(ind, A, hoje);
    const sb = serieDiaria(ind, B, hoje);
    const mapa = (l: typeof sa) => new Map(l.map((x, i) => [eixo ? eixo.chave(x.data) : i + 1, x.valor]));
    const ma = mapa(sa), mb = mapa(sb);
    const chaves = [...new Set([...ma.keys(), ...mb.keys()])].sort((x, y) => x - y);
    return {
      rotulos: chaves.map((k) => (eixo ? eixo.rotulo(k) : `${k}º dia`)),
      a: chaves.map((k) => ma.get(k) ?? null),
      b: chaves.map((k) => mb.get(k) ?? null),
    };
  }, [ind, A, B, tipo, hoje]);
  return <GraficoSobreposto rotulos={dados.rotulos} a={dados.a} b={dados.b} nomeA={nomeA} nomeB={nomeB} formato={ind.formato} />;
}

function GraficoRotas({ ind, A, B, hoje, nomeA, nomeB }: { ind: Indicador; A: Lado; B: Lado; hoje: string; nomeA: string; nomeB: string }) {
  const itens = useMemo(() => quebrar(ind, 'rota', A, B, hoje).sort((x, y) => y.volume - x.volume).slice(0, 12), [ind, A, B, hoje]);
  if (!itens.length) return <div className={d.vazio}>Sem dados por rota.</div>;
  return <GraficoSobreposto barras rotulos={itens.map((x) => x.chave)} a={itens.map((x) => x.a)} b={itens.map((x) => x.b)} nomeA={nomeA} nomeB={nomeB} formato={ind.formato} />;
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
                    <td data-num>
                      <span className={s.valorB}>
                        {fmtValor(ind.formato, x.b)}
                        <span className={s.dif} data-sentido={x.sentido}>
                          <Seta sentido={x.sentido} valor={x.diferenca} />({fmtDif(ind.formato, x.diferenca)})
                        </span>
                      </span>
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
                      <td colSpan={5} className={s.notasCelula}>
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

// ------------------------------------------------------------------ intervalo livre
function Livre(props: { chave: string; min: string; max: string; mudar: (v: string) => void }) {
  const [de0, ate0] = props.chave.split('..');
  const [de, setDe] = useState(de0 ?? '');
  const [ate, setAte] = useState(ate0 ?? '');
  const mudar = (a: string, b: string) => {
    if (a && b) props.mudar(`${a}..${b}`);
  };
  return (
    <div className={s.livre}>
      <input type="date" value={de} min={props.min} max={props.max} onChange={(e) => (setDe(e.target.value), mudar(e.target.value, ate))} />
      <span>a</span>
      <input type="date" value={ate} min={props.min} max={props.max} onChange={(e) => (setAte(e.target.value), mudar(de, e.target.value))} />
    </div>
  );
}
