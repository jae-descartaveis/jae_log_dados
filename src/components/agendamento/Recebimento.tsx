'use client';

import { ArrowLeft, Checkmark, ChevronLeft, ChevronRight, Close, Edit, EventSchedule, Information, View, WarningAlt } from '@carbon/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useState } from 'react';
import p from '@/components/comum/painel.module.css';
import {
  baixaLancada,
  calculoRecebimento,
  diaSemana,
  fmtData,
  fmtMin,
  fmtNum,
  HORARIOS,
  HORARIOS_VAZIOS,
  recebimentoBase,
  resumir,
  semBaixa,
  somarDias,
  totaisNotas,
  type Horarios,
} from '@/lib/agendamento/regras';
import type { Agendamento, Recebimento as TRecebimento } from '@/lib/agendamento/tipos';
import { useDadosAgendamento } from './DadosAgendamento';
import { StatusWms, useSincronizacaoWms } from './SincronizacaoWms';
import { Item, TabelaNotas } from './DetalheAgendamento';
import { FormReagendar } from './Reagendar';
import s from './agendamento.module.css';

const URL = '/agendamento/recebimento';

const nfs = (a: Agendamento) => a.notas.map((n) => n.nfNumero).filter(Boolean).join(', ') || '—';
/** Ordem das linhas do dia: o que falta resolver primeiro. */
const ORDEM_ESTADO: Record<Agendamento['estado'], number> = { agendado: 0, nao_entregue: 1, recebido: 2, cancelado: 3 };

/** Entrega: entregue (recebido), não entregue, aguardando baixa ou cancelado. */
function Entrega({ a, hoje }: { a: Agendamento; hoje: string }) {
  const [texto, tom] =
    a.estado === 'recebido'
      ? [baixaLancada(a) ? 'Entregue' : 'Entregue · sem baixa', 'verde']
      : a.estado === 'nao_entregue'
        ? ['Não entregue', 'vermelho']
        : a.estado === 'cancelado'
          ? ['Cancelado', 'vermelho']
          : semBaixa(a, hoje)
            ? ['Aguardando baixa', 'amarelo']
            : ['Agendado', 'neutro'];
  return (
    <span className={s.situacao} data-tom={tom}>
      {texto}
    </span>
  );
}

/** Horário editável na própria linha; grava ao sair do campo, se mudou. */
function CelulaHora({ valor, rotulo, disabled, onSalvar }: { valor: string; rotulo: string; disabled: boolean; onSalvar: (v: string) => Promise<void> }) {
  const [v, setV] = useState(valor);
  const [gravando, setGravando] = useState(false);
  useEffect(() => setV(valor), [valor]);
  if (disabled) return <span className="mono">{valor || '—'}</span>;
  return (
    <input
      type="time"
      className={s.horaLinha}
      value={v}
      aria-label={rotulo}
      data-gravando={gravando || undefined}
      onChange={(e) => setV(e.target.value)}
      onBlur={async () => {
        if (v === valor) return;
        setGravando(true);
        try {
          await onSalvar(v);
        } catch (e) {
          alert(e instanceof Error ? e.message : 'Erro ao gravar o horário.');
          setV(valor);
        } finally {
          setGravando(false);
        }
      }}
    />
  );
}

/** Cancelar na linha (carga não entregue): motivo opcional e confirmação. */
function FormCancelar({ a, onConfirmar, onVoltar }: { a: Agendamento; onConfirmar: (motivo: string) => void; onVoltar: () => void }) {
  const [motivo, setMotivo] = useState('');
  return (
    <span className={s.confirmar}>
      Cancelar {a.senha}?
      <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (opcional)" style={{ width: 240 }} aria-label="Motivo do cancelamento" />
      <button type="button" className={s.botaoPerigo} onClick={() => onConfirmar(motivo.trim())}>
        Confirmar
      </button>
      <button type="button" className={p.botao} onClick={onVoltar}>
        Voltar
      </button>
    </span>
  );
}

/**
 * RECEBIMENTO (baixa): a tela abre no dia atual (decisão de 26/11/2026); a baixa é lançada no dia seguinte
 * ao da entrega, então quem dá baixa clica em "Ontem" ou ajusta a data.
 * Revisão de 26/11/2026: uma tabela só com as cargas do dia e os 5 horários sempre à mostra (são os campos
 * preenchidos antes de finalizar), editáveis na linha. Cada carga é marcada como entregue (Recebido) ou não
 * entregue; a não entregue é reagendada ou cancelada e, sem nenhum dos dois, continua como não entregue.
 * Dar baixa abre o formulário completo abaixo da tabela.
 */
export function Recebimento({ agendamentoId, podeEditar }: { agendamentoId: number | null; podeEditar: boolean }) {
  const { hoje, lista, salvar } = useDadosAgendamento();
  const router = useRouter();
  const a = agendamentoId !== null ? lista.find((x) => x.id === agendamentoId) ?? null : null;
  const ontem = somarDias(hoje, -1);
  // Vindo da Agenda, abre no dia daquele agendamento; senão, no dia atual.
  const [dia, setDia] = useState(a?.dataAgenda ?? hoje);
  const [acao, setAcao] = useState<{ id: number; tipo: 'reagendar' | 'cancelar' } | null>(null);
  // Início e fim da contagem chegam do WMS a cada minuto enquanto a tela está aberta.
  const wms = useSincronizacaoWms(dia);

  const doDia = lista
    .filter((x) => x.dataAgenda === dia)
    .sort((x, y) => ORDEM_ESTADO[x.estado] - ORDEM_ESTADO[y.estado] || x.fornecedor.localeCompare(y.fornecedor, 'pt-BR'));
  const r = resumir(doDia);
  const anteriores = lista.filter((x) => semBaixa(x, hoje) && x.dataAgenda < dia);
  const maisAntigo = anteriores.reduce<string | null>((m, x) => (m === null || x.dataAgenda < m ? x.dataAgenda : m), null);
  const abrir = (id: number) => router.push(`${URL}?agendamento=${id}`);

  const gravar = async (novo: Agendamento) => {
    try {
      await salvar(novo);
      return true;
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Erro ao salvar.');
      return false;
    }
  };
  const gravarHora = (x: Agendamento, campo: keyof Horarios, valor: string) =>
    salvar({ ...x, recebimento: { ...(x.recebimento ?? recebimentoBase(x)), [campo]: valor } }).then(() => undefined);
  const recebido = (x: Agendamento) => gravar({ ...x, estado: 'recebido', recebimento: x.recebimento ?? recebimentoBase(x) });
  const naoEntregue = (x: Agendamento) => gravar({ ...x, estado: 'nao_entregue' });

  return (
    <main className={s.pagina}>
      <div className={s.cabecalho}>
        <div>
          <h1 className={s.titulo}>Recebimento</h1>
          <p className={s.sub}>Baixa, no dia seguinte, das cargas agendadas: horários, entregue ou não entregue. As não entregues são reagendadas ou canceladas.</p>
        </div>
        <div className={s.acoes}>
          <Link href="/agendamento" className={p.botao}>
            <ArrowLeft size={16} /> Voltar à agenda
          </Link>
        </div>
      </div>

      <section className={s.filtros} aria-label="Dia da entrega">
        <label>
          <span className="rotulo">Dia da entrega</span>
          <span className={s.navData}>
            <button className={s.navBotao} onClick={() => setDia(somarDias(dia, -1))} aria-label="Dia anterior">
              <ChevronLeft size={16} />
            </button>
            <input type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
            <button className={s.navBotao} onClick={() => setDia(somarDias(dia, 1))} aria-label="Próximo dia">
              <ChevronRight size={16} />
            </button>
            {/* Atalhos: Hoje (padrão) e Ontem (quem lança a baixa do dia anterior). */}
            <span className={p.segmentado} style={{ marginTop: 0, marginLeft: 8 }}>
              <button aria-pressed={dia === hoje} onClick={() => setDia(hoje)}>
                Hoje
              </button>
              <button aria-pressed={dia === ontem} onClick={() => setDia(ontem)}>
                Ontem
              </button>
            </span>
            <span className={s.diaSemana}>{diaSemana(dia)}</span>
          </span>
        </label>
      </section>

      {/* Indicadores que saíram da Agenda (26/11/2026). */}
      <section className={s.kpis} style={{ '--n': 4 } as React.CSSProperties} aria-label={`Indicadores de ${fmtData(dia)}`}>
        <div className={s.kpi} data-tom="verde">
          <span className="rotulo">Notas recebidas</span>
          <div className={s.kpiValor}>
            {r.notasRecebidas}/{r.notas}
          </div>
          <div className={s.kpiCtx}>{r.notas ? `${Math.round((r.notasRecebidas / r.notas) * 100)}% das notas do dia` : 'sem agendamentos'}</div>
        </div>
        <div className={s.kpi} data-tom="amarelo">
          <span className="rotulo">Notas aguardando baixa</span>
          <div className={s.kpiValor}>{r.notasAguardando}</div>
          <div className={s.kpiCtx}>em {doDia.filter((x) => x.estado === 'agendado' || (x.estado === 'recebido' && !baixaLancada(x))).length} agendamento(s) · inclui os recebidos sem baixa</div>
        </div>
        <div className={s.kpi} data-tom="vermelho">
          <span className="rotulo">Notas não entregues</span>
          <div className={s.kpiValor}>{r.notasNaoEntregues}</div>
          <div className={s.kpiCtx}>aguardando reagendar ou cancelar</div>
        </div>
        <div className={s.kpi}>
          <span className="rotulo">Tempo médio de descarga</span>
          <div className={s.kpiValor}>{r.descargaMediaMin !== null ? fmtMin(r.descargaMediaMin) : '—'}</div>
          <div className={s.kpiCtx}>entrada para descarga → saída</div>
        </div>
      </section>

      {anteriores.length > 0 && maisAntigo && (
        <div className={s.avisoPendente}>
          <WarningAlt size={16} />
          <span>
            <strong>{anteriores.length}</strong> agendamento(s) de dias anteriores ainda sem baixa (o mais antigo em {fmtData(maisAntigo)}).
          </span>
          <button className={p.botao} onClick={() => setDia(maisAntigo)}>
            Ir para {fmtData(maisAntigo)}
          </button>
        </div>
      )}

      <section className={s.bloco}>
        <h2 className="rotulo">Cargas de {fmtData(dia)}</h2>
        <div className={s.tabelaCaixa} style={{ minHeight: 0 }}>
          <table className={`${s.tabela} ${s.tabelaRecebimento}`}>
            {/* Larguras fixas: a tabela cabe na tela sem rolar para o lado; o fornecedor fica com o resto. */}
            <colgroup>
              <col style={{ width: 56 }} />
              <col />
              <col style={{ width: 92 }} />
              <col style={{ width: 48 }} />
              <col style={{ width: 104 }} />
              {HORARIOS.map((h) => (
                <col key={h.campo} style={{ width: 66 }} />
              ))}
              <col style={{ width: 136 }} />
              <col style={{ width: 284 }} />
            </colgroup>
            <thead>
              <tr>
                <th>
                  <button tabIndex={-1}>Senha</button>
                </th>
                <th>
                  <button tabIndex={-1}>Fornecedor</button>
                </th>
                <th>
                  <button tabIndex={-1}>NF</button>
                </th>
                <th data-num>
                  <button tabIndex={-1}>Vol.</button>
                </th>
                <th>
                  <button tabIndex={-1}>Portão</button>
                </th>
                {HORARIOS.map((h) => (
                  <th key={h.campo} className={s.colHora} title={h.wms ? `${h.rotulo}: vem do WMS (não é digitado)` : h.rotulo}>
                    <button tabIndex={-1}>
                      {h.curto}
                      {h.wms && <span className={s.wms}>WMS</span>}
                    </button>
                  </th>
                ))}
                <th>
                  <button tabIndex={-1}>Entrega</button>
                </th>
                <th aria-label="Ações"></th>
              </tr>
            </thead>
            <tbody>
              {doDia.map((x) => {
                const fechado = x.estado === 'cancelado';
                const aberta = acao?.id === x.id;
                return (
                  <Fragment key={x.id}>
                    <tr data-selecionado={x.id === a?.id} data-estado={x.estado} data-sem-baixa={semBaixa(x, hoje)}>
                      <td className="mono">{x.senha}</td>
                      <td className={s.fornecedor} title={x.fornecedor}>
                        {x.fornecedor}
                      </td>
                      {/* Uma linha só: a primeira NF e "+N" para as demais; todas no title. */}
                      <td className="mono" title={nfs(x)}>
                        {x.notas[0]?.nfNumero ?? '—'}
                        {x.notas.length > 1 && <span className={s.qtdNotas}>+{x.notas.length - 1}</span>}
                      </td>
                      <td data-num>{fmtNum(totaisNotas(x.notas).volumes)}</td>
                      <td title={x.local}>{x.local}</td>
                      {HORARIOS.map((h) => (
                        <td key={h.campo} className={s.colHora}>
                          <CelulaHora
                            valor={x.recebimento?.[h.campo] ?? ''}
                            rotulo={`${h.rotulo} de ${x.senha}`}
                            disabled={!podeEditar || fechado || !!h.wms}
                            onSalvar={(v) => gravarHora(x, h.campo, v)}
                          />
                        </td>
                      ))}
                      <td>
                        <Entrega a={x} hoje={hoje} />
                      </td>
                      <td className={s.celAcoes} style={{ textAlign: 'right' }}>
                        <span className={s.acoesLinha}>
                          {podeEditar && x.estado === 'agendado' && (
                            <>
                              <button className={s.acaoLinha} onClick={() => abrir(x.id)} title="Abrir o formulário completo da baixa">
                                <Checkmark size={16} /> Dar baixa
                              </button>
                              <button className={s.acaoLinha} data-tom="verde" onClick={() => recebido(x)} title="Marcar como entregue, sem abrir o formulário">
                                Recebido
                              </button>
                              <button className={s.acaoLinha} data-tom="vermelho" onClick={() => naoEntregue(x)} title="A carga não veio: depois reagende ou cancele">
                                Não entregue
                              </button>
                            </>
                          )}
                          {podeEditar && x.estado === 'nao_entregue' && (
                            <>
                              <button className={s.acaoLinha} onClick={() => setAcao(aberta && acao.tipo === 'reagendar' ? null : { id: x.id, tipo: 'reagendar' })}>
                                <EventSchedule size={16} /> Reagendar
                              </button>
                              <button className={s.acaoLinha} onClick={() => setAcao(aberta && acao.tipo === 'cancelar' ? null : { id: x.id, tipo: 'cancelar' })}>
                                <Close size={16} /> Cancelar
                              </button>
                              <button className={s.acaoLinha} data-tom="verde" onClick={() => recebido(x)} title="Corrigir: a carga foi entregue">
                                Recebido
                              </button>
                            </>
                          )}
                          {x.estado === 'recebido' && baixaLancada(x) && (
                            <button className={s.acaoLinha} onClick={() => abrir(x.id)}>
                              <View size={16} /> Ver baixa
                            </button>
                          )}
                          {/* Recebido no dia, baixa só no dia seguinte: continua com Dar baixa. */}
                          {podeEditar && x.estado === 'recebido' && !baixaLancada(x) && (
                            <button className={s.acaoLinha} onClick={() => abrir(x.id)} title="A carga chegou; lance a baixa (normalmente no dia seguinte)">
                              <Checkmark size={16} /> Dar baixa
                            </button>
                          )}
                        </span>
                      </td>
                    </tr>
                    {aberta && (
                      <tr data-linha-acao>
                        <td colSpan={7 + HORARIOS.length} style={{ padding: '6px 10px', background: acao.tipo === 'cancelar' ? 'var(--vermelho-bg)' : 'var(--amarelo-bg)' }}>
                          {acao.tipo === 'reagendar' ? (
                            <FormReagendar
                              a={x}
                              hoje={hoje}
                              onConfirmar={async (novo) => {
                                if (!(await gravar(novo))) return;
                                setAcao(null);
                                if (agendamentoId === x.id) router.push(URL);
                              }}
                              onVoltar={() => setAcao(null)}
                            />
                          ) : (
                            <FormCancelar
                              a={x}
                              onConfirmar={async (motivo) => {
                                if (await gravar({ ...x, estado: 'cancelado', motivoCancelamento: motivo || 'Não entregue' })) setAcao(null);
                              }}
                              onVoltar={() => setAcao(null)}
                            />
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {doDia.length === 0 && <div className={s.vazio}>Nenhuma carga agendada para este dia.</div>}
        </div>
        <p className={s.rodapeTabela} style={{ marginTop: 0 }}>
          Os horários gravam ao sair do campo. Não entregue sem reagendar nem cancelar continua como não entregue. <StatusWms res={wms} />
        </p>
      </section>

      {agendamentoId !== null && !a && (
        <div className={p.erro}>
          <WarningAlt size={16} /> Agendamento não encontrado. Volte à agenda e marque a linha de novo.
        </div>
      )}

      {a ? (
        <FormRecebimento key={a.id} a={a} podeEditar={podeEditar} />
      ) : (
        agendamentoId === null && (
          <p className={s.rodapeTabela}>
            Clique em <strong>Dar baixa</strong> numa linha acima (ou marque a linha na <Link href="/agendamento">Agenda</Link> e clique em Recebimento) para abrir o
            formulário completo da baixa.
          </p>
        )
      )}
    </main>
  );
}

/**
 * Formulário completo da baixa (Dar baixa / Ver baixa), já preenchido a partir da linha escolhida.
 * Depois de salva (baixaEm gravado), abre só para visualizar; "Editar baixa" libera para corrigir.
 */
function FormRecebimento({ a, podeEditar }: { a: Agendamento; podeEditar: boolean }) {
  const { hoje, cadastros, salvar } = useDadosAgendamento();
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const r = a.recebimento;
  const futuro = a.dataAgenda >= hoje && !r;
  const [horas, setHoras] = useState<Horarios>(() => (r ? { horaChegada: r.horaChegada, horaEntradaDescarga: r.horaEntradaDescarga, horaInicioContagem: r.horaInicioContagem, horaFimContagem: r.horaFimContagem, horaSaida: r.horaSaida } : HORARIOS_VAZIOS));
  // Os horários também podem ser lançados na tabela acima: acompanha quando os gravados mudam.
  const gravados = r ? HORARIOS.map((h) => r[h.campo]).join('|') : '';
  useEffect(() => {
    if (r) setHoras({ horaChegada: r.horaChegada, horaEntradaDescarga: r.horaEntradaDescarga, horaInicioContagem: r.horaInicioContagem, horaFimContagem: r.horaFimContagem, horaSaida: r.horaSaida });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gravados]);
  const [entregue, setEntregue] = useState(a.estado !== 'nao_entregue');
  // Baixa já lançada: o formulário abre só para visualizar; "Editar baixa" libera os campos.
  const lancada = Boolean(r?.baixaEm);
  const [editando, setEditando] = useState(false);
  const bloqueado = !podeEditar || (lancada && !editando);
  const calc = calculoRecebimento(horas, a.previsaoMin);

  const enviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const t = (k: string) => String(f.get(k) ?? '').trim();
    const n = (k: string) => (t(k) === '' ? null : Number(t(k).replace(/\./g, '').replace(',', '.')));
    const novo: TRecebimento = {
      data: t('data') || a.dataAgenda,
      tipoCarga: t('tipoCarga'),
      local: t('local'),
      tipoRecebimento: t('tipoRecebimento'),
      conferente: t('conferente'),
      nfeValorTotal: n('nfeValorTotal'),
      baixaEm: r?.baixaEm ?? new Date().toISOString(),
      ...horas,
    };
    try {
      await salvar({ ...a, recebimento: novo, estado: entregue ? 'recebido' : 'nao_entregue' });
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar a baixa.');
      setOk(null);
      return;
    }
    setErro(null);
    setEditando(false);
    setOk(entregue ? `Baixa lançada. Agendamento ${a.senha} entregue.` : `Agendamento ${a.senha} marcado como não entregue. Reagende ou cancele na tabela acima.`);
  };

  const lista = (nome: string, valor: string, opcoes: string[]) => (
    <>
      <input name={nome} defaultValue={valor} list={`rec-${nome}`} autoComplete="off" />
      <datalist id={`rec-${nome}`}>
        {opcoes.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
    </>
  );

  return (
    <form onSubmit={enviar} className={s.recebimento} noValidate>
      {futuro && (
        <div className={s.avisoPendente} style={{ margin: 0 }}>
          <Information size={16} />
          <span>Este agendamento é para {a.dataAgenda === hoje ? 'hoje' : fmtData(a.dataAgenda)}. A baixa normalmente é lançada no dia seguinte à entrega.</span>
        </div>
      )}
      <fieldset className={`${s.secao} ${s.secao5}`} disabled={bloqueado}>
        <legend className="rotulo">Horários · {a.senha}</legend>
        {HORARIOS.map((h) => (
          <label key={h.campo}>
            <span className="rotulo">
              {h.rotulo}
              {h.wms && <span className={s.wms}>WMS</span>}
            </span>
            <input type="time" value={horas[h.campo]} disabled={!!h.wms} title={h.wms ? 'Vem do WMS (não é digitado)' : undefined} onChange={(e) => setHoras((x) => ({ ...x, [h.campo]: e.target.value }))} />
          </label>
        ))}
      </fieldset>

      <fieldset className={`${s.secao} ${s.secao4}`} disabled={bloqueado}>
        <legend className="rotulo">Dados do recebimento</legend>
        <label>
          <span className="rotulo">Data do recebimento</span>
          <input name="data" type="date" defaultValue={r?.data ?? a.dataAgenda} />
        </label>
        <label>
          <span className="rotulo">Tipo de carga</span>
          {lista('tipoCarga', r?.tipoCarga ?? a.tipoCarga, cadastros.tiposCarga)}
        </label>
        <label>
          <span className="rotulo">Local de recebimento</span>
          {lista('local', r?.local ?? a.local, cadastros.locais)}
        </label>
        <label>
          <span className="rotulo">Tipo de recebimento</span>
          {lista('tipoRecebimento', r?.tipoRecebimento ?? '', cadastros.tiposRecebimento)}
        </label>
        <label>
          <span className="rotulo">Valor total da NF-e (R$)</span>
          <input name="nfeValorTotal" defaultValue={r?.nfeValorTotal != null ? String(r.nfeValorTotal).replace('.', ',') : ''} inputMode="decimal" className="mono" />
        </label>
        <label>
          <span className="rotulo">Conferente</span>
          {lista('conferente', r?.conferente ?? '', cadastros.conferentes)}
        </label>
        <div className={s.entregaEscolha} role="radiogroup" aria-label="Entrega">
          <span className="rotulo">Entrega</span>
          <span>
            <label>
              <input type="radio" name="entrega" checked={entregue} onChange={() => setEntregue(true)} /> Entregue
            </label>
            <label>
              <input type="radio" name="entrega" checked={!entregue} onChange={() => setEntregue(false)} /> Não entregue
            </label>
          </span>
        </div>
      </fieldset>

      <fieldset className={`${s.secao} ${s.secao5}`} style={{ display: 'grid' }}>
        <legend className="rotulo">Cálculo do recebimento</legend>
        <div className={s.calc}>
          <span className="rotulo">Espera no pátio</span>
          <strong>{calc.espera !== null ? fmtMin(calc.espera) : '—'}</strong>
          <span className={p.dica}>chegada → entrada para descarga</span>
        </div>
        <div className={s.calc}>
          <span className="rotulo">Tempo de descarga</span>
          <strong>{calc.descarga !== null ? fmtMin(calc.descarga) : '—'}</strong>
          <span className={p.dica}>entrada para descarga → saída</span>
        </div>
        <div className={s.calc}>
          <span className="rotulo">Contagem</span>
          <strong>{calc.contagem !== null ? fmtMin(calc.contagem) : '—'}</strong>
          <span className={p.dica}>início → fim da contagem</span>
        </div>
        <div className={s.calc}>
          <span className="rotulo">Tempo de operação</span>
          <strong>{calc.total !== null ? fmtMin(calc.total) : '—'}</strong>
          <span className={p.dica}>chegada → saída</span>
        </div>
        <div className={s.calc} data-tom={calc.diferencaPrevisao === null ? undefined : calc.diferencaPrevisao > 0 ? 'vermelho' : 'verde'}>
          <span className="rotulo">Descarga × previsão</span>
          <strong>
            {calc.diferencaPrevisao === null
              ? '—'
              : calc.diferencaPrevisao > 0
                ? `+${fmtMin(calc.diferencaPrevisao)}`
                : calc.diferencaPrevisao < 0
                  ? `−${fmtMin(-calc.diferencaPrevisao)}`
                  : 'no previsto'}
          </strong>
          <span className={p.dica}>{a.previsaoMin ? `previsão de ${fmtMin(a.previsaoMin)}` : 'agendamento sem previsão'}</span>
        </div>
      </fieldset>

      <fieldset className={`${s.secao} ${s.secaoLeitura}`} style={{ display: 'block' }}>
        <legend className="rotulo">Agendamento (somente leitura)</legend>
        <dl className={`${s.detalhes} ${s.detalhes4}`}>
          <Item r="Senha" v={a.senha} mono />
          <Item r="Fornecedor" v={a.fornecedor} />
          <Item r="Tipo de veículo" v={a.tipoVeiculo} />
          <Item r="Data do contato" v={fmtData(a.dataContato)} />
          <Item r="Data agendada" v={fmtData(a.dataAgenda)} />
          <Item r="Entrega" v={<Entrega a={a} hoje={hoje} />} />
        </dl>
        <div style={{ marginTop: 10 }}>
          <span className="rotulo">Notas fiscais ({a.notas.length})</span>
          <TabelaNotas notas={a.notas} />
        </div>
      </fieldset>

      {podeEditar && (
        <div className={s.rodapeForm}>
          {erro && (
            <div className={p.erro}>
              <WarningAlt size={16} /> {erro}
            </div>
          )}
          {ok && <div className={s.ok}>{ok}</div>}
          <span className={p.dica}>
            {lancada && !editando
              ? `Baixa lançada em ${new Date(r!.baixaEm!).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}. Você está visualizando a baixa.`
              : 'Entregue: o agendamento passa a Recebido. Não entregue: reagende ou cancele na tabela; sem isso, fica como não entregue.'}
          </span>
          <div className={p.botoes}>
            <Link href={URL} className={p.botao}>
              Fechar
            </Link>
            {lancada && !editando ? (
              <button type="button" className={p.botao} onClick={() => { setEditando(true); setOk(null); }}>
                <Edit size={16} /> Editar baixa
              </button>
            ) : (
              <button type="submit" className={p.botaoPrim}>
                <Checkmark size={16} /> Salvar baixa
              </button>
            )}
          </div>
        </div>
      )}
    </form>
  );
}
