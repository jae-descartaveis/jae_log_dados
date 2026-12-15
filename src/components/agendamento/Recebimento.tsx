'use client';

import { ArrowLeft, Checkmark, ChevronLeft, ChevronRight, Close, Edit, EventSchedule, Information, View, WarningAlt } from '@carbon/icons-react';
import Link from 'next/link';
import { Fragment, useEffect, useRef, useState } from 'react';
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
  reagendadosDoDia,
  resumir,
  semBaixa,
  somarDias,
  totaisNotas,
  type Horarios,
} from '@/lib/agendamento/regras';
import type { Agendamento, Recebimento as TRecebimento } from '@/lib/agendamento/tipos';
import { useDadosAgendamento } from './DadosAgendamento';
import { BuscarNotasNfe } from './BuscarNotasNfe';
import { StatusWms, textoPausa, useAtualizacaoAtiva, useSincronizacaoWms } from './SincronizacaoWms';
import { juntarParte, salvarHorario, separarNotas } from '@/app/(agendamento)/agendamento/acoes';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import { CampoMoeda } from '@/components/comum/CampoMoeda';
import { EquipeConferencia } from './EquipeConferencia';
import { Item, SeloParte, TabelaNotas } from './DetalheAgendamento';
import { BotaoNf, MenuNfe, nfAbrivel } from './ItensNfe';
import { reagendar } from './Reagendar';
import s from './agendamento.module.css';

const URL = '/agendamento/recebimento';

const nfs = (a: Agendamento) => a.notas.map((n) => n.nfNumero).filter(Boolean).join(', ') || '—';
/** NFs do agendamento que abrem os itens da NF-e (02/12/2026). */
const nfsItens = (a: Agendamento) => a.notas.map((n) => n.nfNumero).filter((nf): nf is string => nfAbrivel(nf, a.dataAgenda));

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

/** Horários ainda não gravados (para avisar antes de fechar ou recarregar a página e não recarregar a tela por cima). */
const pendentes = new Set<string>();
const temPendente = () => pendentes.size > 0;

/**
 * Horário editável na própria linha (revisão de 27/11/2026). Grava sozinho assim que o horário fica completo
 * (HH:MM), sem esperar sair do campo, e também ao sair; só a coluna mudada vai para o banco. Enquanto grava,
 * fica marcado; se falhar, avisa e mantém o que foi digitado para tentar de novo.
 */
function CelulaHora({ valor, rotulo, disabled, onSalvar }: { valor: string; rotulo: string; disabled: boolean; onSalvar: (v: string) => Promise<void> }) {
  const [v, setV] = useState(valor);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState(false);
  const chave = rotulo;
  const ultimo = useRef(valor);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Valor novo do banco (outra pessoa lançou ou o WMS) entra no campo, se não houver nada digitado pendente.
  useEffect(() => {
    if (!pendentes.has(chave)) setV(valor);
    ultimo.current = valor;
  }, [valor, chave]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const gravar = async (novo: string) => {
    if (timer.current) clearTimeout(timer.current);
    if (novo === ultimo.current) {
      pendentes.delete(chave);
      return;
    }
    if (novo && !/^\d{2}:\d{2}$/.test(novo)) return;
    setGravando(true);
    try {
      await onSalvar(novo);
      ultimo.current = novo;
      pendentes.delete(chave);
      setErro(false);
    } catch (e) {
      setErro(true);
      alert(`${rotulo}: não gravou (${e instanceof Error ? e.message : 'erro'}). O horário continua no campo; tente de novo.`);
    } finally {
      setGravando(false);
    }
  };
  if (disabled) return <span className="mono">{valor || '—'}</span>;
  return (
    <input
      type="time"
      className={s.horaLinha}
      value={v}
      aria-label={rotulo}
      aria-invalid={erro || undefined}
      data-gravando={gravando || undefined}
      title={erro ? 'Não gravou: clique fora do campo para tentar de novo' : undefined}
      onChange={(e) => {
        const novo = e.target.value;
        setV(novo);
        if (novo === ultimo.current) {
          pendentes.delete(chave);
          return;
        }
        pendentes.add(chave);
        // Completo (ou apagado): grava em seguida, sem esperar sair do campo.
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => gravar(novo), 700);
      }}
      onBlur={() => gravar(v)}
    />
  );
}

/**
 * Opções da carga não entregue (abrem na hora, na própria linha): reagendar (nova data) ou cancelar o
 * agendamento. Fechar sem escolher deixa como não entregue.
 */
function OpcoesNaoEntregue({
  a,
  hoje,
  onReagendar,
  onCancelar,
  onFechar,
}: {
  a: Agendamento;
  hoje: string;
  onReagendar: (data: string) => void;
  onCancelar: (motivo: string) => void;
  onFechar: () => void;
}) {
  const [data, setData] = useState(a.dataAgenda >= hoje ? somarDias(a.dataAgenda, 1) : hoje);
  const [motivo, setMotivo] = useState('');
  const valida = data >= hoje && data !== a.dataAgenda;
  return (
    <div className={s.opcoesNaoEntregue}>
      <strong>{a.senha} não entregue. O que fazer?</strong>
      <span className={s.confirmar}>
        Reagendar para
        <input type="date" value={data} min={hoje} onChange={(e) => setData(e.target.value)} className={s.dataCurta} aria-label="Nova data" />
        <button type="button" className={p.botaoPrim} disabled={!valida} onClick={() => onReagendar(data)}>
          <EventSchedule size={16} /> Reagendar
        </button>
      </span>
      <span className={s.confirmar}>
        ou
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (opcional)" style={{ width: 200 }} aria-label="Motivo do cancelamento" />
        <button type="button" className={s.botaoPerigo} onClick={() => onCancelar(motivo.trim())}>
          Cancelar agendamento
        </button>
      </span>
      <button type="button" className={p.botao} onClick={onFechar} title="Fica como não entregue">
        Fechar
      </button>
    </div>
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
  const { hoje, lista, salvar, atualizarLocal, atualizarPeriodo, garantir } = useDadosAgendamento();
  const a = agendamentoId !== null ? lista.find((x) => x.id === agendamentoId) ?? null : null;
  const ontem = somarDias(hoje, -1);
  // Vindo da Agenda, abre no dia daquele agendamento; senão, no dia atual.
  const [dia, setDia] = useState(a?.dataAgenda ?? hoje);
  // Linha com as opções de não entregue abertas.
  const [opcoesId, setOpcoesId] = useState<number | null>(null);
  /** Agendamento com o menu de itens da NF-e aberto (02/12/2026). */
  const [nfId, setNfId] = useState<number | null>(null);
  // Reagendamentos e cancelamentos feitos nesta tela, para Desfazer (volta a não entregue). Ficam até sair da tela.
  const [desfazer, setDesfazer] = useState<Record<number, { antes: Agendamento; texto: string }>>({});
  // Dia aberto fora do período carregado (data digitada ou vindo da Agenda): traz do banco.
  useEffect(() => {
    garantir(dia).catch(() => undefined);
  }, [dia, garantir]);
  const semana = somarDias(hoje, -7);
  // Atualiza a tela a cada 30 s (horários lançados por outras pessoas), sem atrapalhar quem está digitando.
  // Só com a aba visível e no horário (02/12/2026; ver useAtualizacaoAtiva).
  const ativa = useAtualizacaoAtiva();
  useEffect(() => {
    const t = setInterval(() => {
      const foco = document.activeElement;
      if (!ativa || temPendente() || (foco instanceof HTMLInputElement && foco.type === 'time')) return;
      // Só os 7 dias até hoje (e o dia aberto, se for outro) vêm do banco (02/12/2026).
      atualizarPeriodo(dia < semana ? dia : semana, dia > hoje ? dia : hoje);
    }, 30_000);
    // Fechar ou recarregar com horário ainda gravando: o navegador pergunta antes.
    const aviso = (e: BeforeUnloadEvent) => {
      if (temPendente()) e.preventDefault();
    };
    window.addEventListener('beforeunload', aviso);
    return () => {
      clearInterval(t);
      window.removeEventListener('beforeunload', aviso);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativa, dia, hoje]);
  // Início e fim da contagem chegam do WMS a cada minuto enquanto a tela está aberta.
  const { res: wms, recarregar } = useSincronizacaoWms(dia);
  // A equipe é sempre a de hoje: vendo outro dia, consulta hoje também.
  const { res: wmsHoje, recarregar: recarregarHoje } = useSincronizacaoWms(hoje, dia !== hoje);
  const equipe = (dia === hoje ? wms : wmsHoje)?.equipe ?? null;

  const doDia = lista.filter((x) => x.dataAgenda === dia);
  // Ordem fixa (fornecedor, depois ordem de criação): a linha não muda de lugar quando muda a situação (26/11/2026).
  // O reagendado nesta tela continua no mesmo lugar, com Desfazer, até sair da tela.
  const fantasmas = Object.values(desfazer)
    .map((d) => d.antes)
    .filter((x) => x.dataAgenda === dia && !doDia.some((y) => y.id === x.id));
  // Reagendados (27/11/2026): cargas do dia que foram para outra data (registrado ou pela mesma NF depois) continuam
  // na lista do dia, sinalizadas, e contam no total de notas (ex.: 21/22 com 1 reagendada).
  const reag = reagendadosDoDia(lista, dia);
  const movidos = lista.filter((x) => reag.has(x.id) && x.dataAgenda !== dia && !doDia.some((y) => y.id === x.id) && !fantasmas.some((y) => y.id === x.id));
  const linhas = [...doDia, ...fantasmas, ...movidos].sort((x, y) => x.fornecedor.localeCompare(y.fornecedor, 'pt-BR') || x.id - y.id);
  const base = resumir(doDia.filter((x) => !reag.has(x.id)));
  const notasReagendadas = lista.filter((x) => reag.has(x.id)).reduce((n, x) => n + x.notas.length, 0);
  const r = { ...base, notas: base.notas + notasReagendadas, notasReagendadas };
  // Baixa aberta logo abaixo da linha, como um menu suspenso (30/11/2026). Clicar de novo no botão fecha.
  const [baixaId, setBaixaId] = useState<number | null>(agendamentoId);
  // NÃO mexer no endereço aqui (30/11/2026): no Next a chave da página inclui o ?agendamento=; trocar o endereço
  // faz a atualização de 30 s remontar a tela inteira, e a baixa em edição fechava sozinha (perdia o digitado).
  const abrir = (id: number) => setBaixaId((atual) => (atual === id ? null : id));
  // Vindo da Agenda: rola até a baixa aberta.
  useEffect(() => {
    if (agendamentoId !== null) document.getElementById(`baixa-${agendamentoId}`)?.scrollIntoView({ block: 'start' });
  }, [agendamentoId]);

  const gravar = async (novo: Agendamento) => {
    try {
      await salvar(novo);
      return true;
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Erro ao salvar.');
      return false;
    }
  };
  // Um horário: grava só aquela coluna no banco e atualiza a linha com o que está lá (inclui o que outros lançaram).
  const gravarHora = async (x: Agendamento, campo: keyof Horarios, valor: string) => {
    if (campo !== 'horaChegada' && campo !== 'horaEntradaDescarga' && campo !== 'horaSaida') return;
    const res = await chamarAcao(() => salvarHorario(x.id, campo, valor));
    if ('erro' in res) throw new Error(res.erro);
    atualizarLocal(x.id, (atual) => ({ ...atual, recebimento: { ...(atual.recebimento ?? recebimentoBase(atual)), ...res.horas } }));
  };
  const recebido = (x: Agendamento) => gravar({ ...x, estado: 'recebido', recebimento: x.recebimento ?? recebimentoBase(x) });
  // Não entregue: grava na hora (sem escolher nada, fica assim) e já abre as opções de reagendar ou cancelar.
  const naoEntregue = async (x: Agendamento) => {
    if (await gravar({ ...x, estado: 'nao_entregue' })) setOpcoesId(x.id);
  };
  const reagendarAqui = async (x: Agendamento, data: string) => {
    if (!(await gravar(reagendar(x, data)))) return;
    setDesfazer((d) => ({ ...d, [x.id]: { antes: x, texto: `Reagendado p/ ${fmtData(data).slice(0, 5)}` } }));
    setOpcoesId(null);
  };
  const cancelarAqui = async (x: Agendamento, motivo: string) => {
    if (!(await gravar({ ...x, estado: 'cancelado', motivoCancelamento: motivo || 'Não entregue' }))) return;
    setDesfazer((d) => ({ ...d, [x.id]: { antes: x, texto: 'Cancelado' } }));
    setOpcoesId(null);
  };
  // Marcado como recebido por engano (a carga não veio): volta a não entregue, apaga horários e baixa
  // (não houve recebimento) e abre reagendar ou cancelar. Desfazer devolve tudo como estava.
  const naoVeio = async (x: Agendamento) => {
    if (!(await gravar({ ...x, estado: 'nao_entregue', recebimento: null }))) return;
    setDesfazer((d) => ({ ...d, [x.id]: { antes: x, texto: 'Não entregue' } }));
    setOpcoesId(x.id);
  };
  // Marcado como recebido (ou não entregue) sem querer e a carga ainda é esperada: volta a aguardando (15/12/2026).
  // Os horários já lançados ficam (podem ser reais, ex.: o carro chegou e ainda não descarregou).
  const voltarAguardando = async (x: Agendamento) => {
    if (await gravar({ ...x, estado: 'agendado' })) setOpcoesId(null);
  };
  // Desfazer: volta ao que era antes do reagendamento/cancelamento (não entregue) e reabre as opções.
  const desfazerAqui = async (id: number) => {
    const d = desfazer[id];
    if (!d || !(await gravar(d.antes))) return;
    setDesfazer((x) => {
      const n = { ...x };
      delete n[id];
      return n;
    });
    setOpcoesId(id);
  };

  return (
    <main className={s.pagina}>
      <div className={s.cabecalho}>
        <div>
          <h1 className={s.titulo}>Recebimento</h1>
          <p className={s.sub}>Baixa, no dia seguinte, das cargas agendadas: horários, entregue ou não entregue. As não entregues são reagendadas ou canceladas.</p>
        </div>
        <div className={s.acoes}>
          <BuscarNotasNfe podeEditar={podeEditar} />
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
      <section className={s.kpis} style={{ '--n': 5 } as React.CSSProperties} aria-label={`Indicadores de ${fmtData(dia)}`}>
        <div className={s.kpi} data-tom="verde">
          <span className="rotulo">Notas recebidas</span>
          <div className={s.kpiValor}>
            {r.notasRecebidas}/{r.notas}
          </div>
          <div className={s.kpiCtx}>{r.notas ? `${Math.round((r.notasRecebidas / r.notas) * 100)}% das notas do dia${r.notasReagendadas ? ` · ${r.notasReagendadas} reagendada(s)` : ''}` : 'sem agendamentos'}</div>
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
          <span className="rotulo">Tempo médio em recebimento</span>
          <div className={s.kpiValor}>{r.descargaMediaMin !== null ? fmtMin(r.descargaMediaMin) : '—'}</div>
          <div className={s.kpiCtx}>entrada para descarga → saída</div>
        </div>
        <div className={s.kpi}>
          <span className="rotulo">Tempo médio total da operação</span>
          <div className={s.kpiValor}>{r.operacaoMediaMin !== null ? fmtMin(r.operacaoMediaMin) : '—'}</div>
          <div className={s.kpiCtx}>chegada → saída · {r.operacaoNfs} NF(s) com os dois horários</div>
        </div>
      </section>

      <section className={s.bloco}>
        <h2 className="rotulo">Cargas de {fmtData(dia)}</h2>
        {/* Sem rolagem interna: todas as cargas do dia aparecem direto na página (26/11/2026). */}
        <div className={s.tabelaCaixa} style={{ minHeight: 0, maxHeight: 'none' }}>
          <table className={`${s.tabela} ${s.tabelaRecebimento}`}>
            {/* Larguras fixas: a tabela cabe na tela sem rolar para o lado; o fornecedor fica com o resto. */}
            <colgroup>
              <col style={{ width: 64 }} />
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
              {linhas.map((x) => {
                const desf = desfazer[x.id];
                // Fantasma: reagendado nesta tela para outro dia; fica no lugar só para poder desfazer.
                const fantasma = !doDia.some((y) => y.id === x.id);
                // Reagendado para outra data (sem Desfazer desta tela): só informa, sem horários nem ações.
                const reagPara = desf ? undefined : reag.get(x.id);
                const fechado = fantasma || x.estado === 'cancelado' || !!reagPara;
                const aberta = opcoesId === x.id && x.estado === 'nao_entregue' && !fantasma;
                return (
                  <Fragment key={x.id}>
                    <tr data-selecionado={x.id === baixaId} data-estado={fantasma || reagPara ? 'reagendado' : x.estado} data-sem-baixa={!fantasma && !reagPara && semBaixa(x, hoje)}>
                      <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                        {x.senha}
                        <SeloParte a={x} lista={lista} />
                      </td>
                      <td className={s.fornecedor} title={x.fornecedor}>
                        {x.fornecedor}
                      </td>
                      {/* Uma linha só: a primeira NF e "+N" para as demais; todas no title. */}
                      <td className="mono" title={nfs(x)}>
                        {nfsItens(x).length ? (
                          <BotaoNf
                            nf={x.notas[0]?.nfNumero || nfsItens(x)[0]}
                            aberta={nfId === x.id}
                            onClick={() => setNfId(nfId === x.id ? null : x.id)}
                            extra={x.notas.length > 1 && <span className={s.qtdNotas}>+{x.notas.length - 1}</span>}
                          />
                        ) : (
                          <>
                            {x.notas[0]?.nfNumero ?? '—'}
                            {x.notas.length > 1 && <span className={s.qtdNotas}>+{x.notas.length - 1}</span>}
                          </>
                        )}
                      </td>
                      <td data-num>{fmtNum(totaisNotas(x.notas).volumes)}</td>
                      <td title={x.local}>{x.local}</td>
                      {HORARIOS.map((h) => (
                        <td key={h.campo} className={s.colHora}>
                          <CelulaHora
                            valor={reagPara ? '' : (x.recebimento?.[h.campo] ?? '')}
                            rotulo={`${h.rotulo} de ${x.senha}`}
                            disabled={!podeEditar || fechado || !!h.wms}
                            onSalvar={(v) => gravarHora(x, h.campo, v)}
                          />
                        </td>
                      ))}
                      <td>
                        {reagPara ? (
                          <span className={s.situacao} data-tom="neutro" title={`Esta carga não veio neste dia e foi para ${fmtData(reagPara)}`}>
                            Reagendado p/ {fmtData(reagPara).slice(0, 5)}
                          </span>
                        ) : desf ? (
                          <span className={s.situacao} data-tom={desf.texto === 'Cancelado' ? 'vermelho' : 'neutro'}>
                            {desf.texto}
                          </span>
                        ) : (
                          <Entrega a={x} hoje={hoje} />
                        )}
                      </td>
                      <td className={s.celAcoes} style={{ textAlign: 'right' }}>
                        {!reagPara && (
                        <span className={s.acoesLinha}>
                          {/* Desfaz o reagendamento ou o cancelamento feito agora (não cancela a nota). */}
                          {podeEditar && desf && (
                            <button className={s.acaoLinha} onClick={() => desfazerAqui(x.id)} title="Desfaz esta operação: volta a não entregue">
                              Desfazer
                            </button>
                          )}
                          {podeEditar && !desf && x.estado === 'agendado' && (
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
                          {podeEditar && !desf && x.estado === 'nao_entregue' && (
                            <>
                              <button className={s.acaoLinha} onClick={() => setOpcoesId(aberta ? null : x.id)}>
                                <EventSchedule size={16} /> Reagendar ou cancelar
                              </button>
                              <button className={s.acaoLinha} data-tom="verde" onClick={() => recebido(x)} title="Corrigir: a carga foi entregue">
                                Recebido
                              </button>
                              <button className={s.acaoLinha} onClick={() => voltarAguardando(x)} title="Corrigir: marcado sem querer; a carga ainda é esperada">
                                Aguardando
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
                          {podeEditar && !desf && x.estado === 'recebido' && (
                            <button className={s.acaoLinha} data-tom="vermelho" onClick={() => naoVeio(x)} title="Corrigir: foi marcado como recebido, mas a carga não veio (apaga horários e baixa; dá para desfazer)">
                              Não veio
                            </button>
                          )}
                          {podeEditar && !desf && x.estado === 'recebido' && (
                            <button className={s.acaoLinha} onClick={() => voltarAguardando(x)} title="Corrigir: marcado como recebido sem querer; a carga ainda é esperada (os horários lançados ficam)">
                              Aguardando
                            </button>
                          )}
                        </span>
                        )}
                      </td>
                    </tr>
                    {nfId === x.id && nfsItens(x).length > 0 && (
                      <tr className={s.linhaNfe}>
                        <td colSpan={7 + HORARIOS.length}>
                          {/* Devolução de Item (04/12/2026): só aqui no Recebimento, para quem não é leitor. */}
                          <MenuNfe nfs={nfsItens(x)} fornecedor={x.fornecedor} dataAgenda={x.dataAgenda} onFechar={() => setNfId(null)} devolucao={podeEditar ? { agendamentoId: x.id } : undefined} />
                        </td>
                      </tr>
                    )}
                    {baixaId === x.id && !fantasma && !reagPara && (
                      <tr className={s.linhaBaixa} id={`baixa-${x.id}`}>
                        <td colSpan={7 + HORARIOS.length}>
                          <FormRecebimento
                            key={x.id}
                            a={x}
                            podeEditar={podeEditar}
                            onFechar={(naoEntregueSalvo) => {
                              abrir(x.id);
                              if (naoEntregueSalvo) setOpcoesId(x.id);
                            }}
                          />
                        </td>
                      </tr>
                    )}
                    {aberta && (
                      <tr data-linha-acao>
                        <td colSpan={7 + HORARIOS.length} style={{ padding: '6px 10px', background: 'var(--amarelo-bg)' }}>
                          <OpcoesNaoEntregue a={x} hoje={hoje} onReagendar={(d) => reagendarAqui(x, d)} onCancelar={(m) => cancelarAqui(x, m)} onFechar={() => setOpcoesId(null)} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {linhas.length === 0 && <div className={s.vazio}>Nenhuma carga agendada para este dia.</div>}
        </div>
        <p className={s.rodapeTabela} style={{ marginTop: 0 }}>
          Os horários gravam sozinhos assim que ficam completos (HH:MM); a tela se atualiza a cada 30 s com o que os outros lançaram.{textoPausa(ativa)} Não entregue sem reagendar nem cancelar continua como não entregue. <StatusWms res={wms} />
        </p>
      </section>

      {agendamentoId !== null && !a && (
        <div className={p.erro}>
          <WarningAlt size={16} /> Agendamento não encontrado. Volte à agenda e marque a linha de novo.
        </div>
      )}

      {baixaId === null && (
        <p className={s.rodapeTabela}>
          Clique em <strong>Dar baixa</strong> numa linha acima (ou marque a linha na <Link href="/agendamento">Agenda</Link> e clique em Recebimento): o formulário
          da baixa abre logo abaixo da linha.
        </p>
      )}

      <EquipeConferencia
        equipe={equipe}
        recebimentos={lista.filter((x) => x.dataAgenda === hoje && (x.estado === 'agendado' || x.estado === 'recebido'))}
        podeEditar={podeEditar}
        onMudou={dia === hoje ? recarregar : recarregarHoje}
      />

    </main>
  );
}

/**
 * Formulário completo da baixa (Dar baixa / Ver baixa), já preenchido a partir da linha escolhida.
 * Depois de salva (baixaEm gravado), abre só para visualizar; "Editar baixa" libera para corrigir.
 */
function FormRecebimento({ a, podeEditar, onFechar }: { a: Agendamento; podeEditar: boolean; onFechar: (naoEntregueSalvo: boolean) => void }) {
  const { hoje, cadastros, salvar, lista: agendamentos } = useDadosAgendamento();
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const r = a.recebimento;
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
  const varias = a.notas.length > 1;

  const enviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const t = (k: string) => String(f.get(k) ?? '').trim();
    const n = (k: string) => (t(k) === '' ? null : Number(t(k).replace(/\./g, '').replace(',', '.')));
    // Várias notas (30/11/2026): valor e conferente por nota; o recebimento guarda a soma e os nomes.
    const notas = varias ? a.notas.map((x, i) => ({ ...x, valorNfe: n(`nfeValor-${i}`), conferente: t(`conferente-${i}`) })) : a.notas.map((x) => ({ ...x, valorNfe: n('nfeValorTotal'), conferente: t('conferente') }));
    const valores = notas.map((x) => x.valorNfe).filter((v): v is number => v !== null);
    const novo: TRecebimento = {
      data: t('data') || a.dataAgenda,
      tipoCarga: t('tipoCarga'),
      local: t('local'),
      tipoRecebimento: t('tipoRecebimento'),
      conferente: varias ? [...new Set(notas.map((x) => x.conferente).filter(Boolean))].join(', ') : t('conferente'),
      nfeValorTotal: varias ? (valores.length ? Math.round(valores.reduce((s, v) => s + v, 0) * 100) / 100 : null) : n('nfeValorTotal'),
      baixaEm: r?.baixaEm ?? new Date().toISOString(),
      ...horas,
    };
    try {
      await salvar({ ...a, notas, recebimento: novo, estado: entregue ? 'recebido' : 'nao_entregue' });
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar a baixa.');
      setOk(null);
      return;
    }
    setErro(null);
    setEditando(false);
    // Salvou: fecha. Não entregue já abre as opções de reagendar ou cancelar na linha.
    onFechar(!entregue);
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
    <form
      onSubmit={enviar}
      className={s.recebimento}
      noValidate
      // Enter num campo (ou escolhendo sugestão da lista) não salva nem fecha: só o botão Salvar baixa.
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault();
      }}
    >
      <fieldset className={`${s.secao} ${s.secao5}`} disabled={bloqueado}>
        <legend className="rotulo">
          Horários · {a.senha}
          <SeloParte a={a} lista={agendamentos} />
        </legend>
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
        {!varias && (
          <>
            <label>
              <span className="rotulo">Valor total da NF-e (R$)</span>
              <CampoMoeda name="nfeValorTotal" valor={a.notas[0]?.valorNfe ?? r?.nfeValorTotal ?? null} className="mono" placeholder="0,00" />
            </label>
            <label>
              <span className="rotulo">Conferente</span>
              {lista('conferente', a.notas[0]?.conferente || r?.conferente || '', cadastros.conferentes)}
            </label>
          </>
        )}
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

      {/* Várias notas (30/11/2026): os campos da baixa por nota, numerados como na lista do agendamento. */}
      {varias && (
        <fieldset className={`${s.secao} ${s.secao4}`} disabled={bloqueado}>
          <legend className="rotulo">Notas da baixa ({a.notas.length})</legend>
          {a.notas.map((x, i) => (
            <Fragment key={i}>
              <div className={s.calc}>
                <span className="rotulo">Nota {i + 1}</span>
                <strong className="mono">NF {x.nfNumero || '—'}</strong>
                <span className={p.dica}>
                  OC {x.ordemCompra || '—'} · {fmtNum(x.quantidade)} vol.{x.tipoProduto ? ` · ${x.tipoProduto}` : ''}
                </span>
              </div>
              <label>
                <span className="rotulo">Valor da NF-e {i + 1} (R$)</span>
                <CampoMoeda name={`nfeValor-${i}`} valor={x.valorNfe ?? null} className="mono" placeholder="0,00" />
              </label>
              <label>
                <span className="rotulo">Conferente da nota {i + 1}</span>
                <input name={`conferente-${i}`} defaultValue={x.conferente || (i === 0 ? r?.conferente : '') || ''} list="rec-conferente-nota" autoComplete="off" />
              </label>
              <div className={s.calc}>
                <span className="rotulo">
                  Contagem da nota {i + 1}
                  <span className={s.wms}>WMS</span>
                </span>
                <strong className="mono">{x.horaInicioContagem ? `${x.horaInicioContagem} – ${x.horaFimContagem || 'em andamento'}` : '—'}</strong>
              </div>
            </Fragment>
          ))}
          <datalist id="rec-conferente-nota">
            {cadastros.conferentes.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </fieldset>
      )}

      <fieldset className={`${s.secao} ${s.secao5}`} style={{ display: 'grid' }}>
        <legend className="rotulo">Cálculo do recebimento</legend>
        <div className={s.calc}>
          <span className="rotulo">Espera no pátio</span>
          <strong>{calc.espera !== null ? fmtMin(calc.espera) : '—'}</strong>
          <span className={p.dica}>chegada → entrada para descarga</span>
        </div>
        <div className={s.calc}>
          <span className="rotulo">Tempo em recebimento</span>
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
          <span className="rotulo">Tempo em recebimento × previsão</span>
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
          {podeEditar && <SepararNotas a={a} />}
          <TabelaNotas notas={a.notas} fornecedor={a.fornecedor} dataAgenda={a.dataAgenda} devolucao={podeEditar ? { agendamentoId: a.id } : undefined} />
        </div>
      </fieldset>

      {/* Rodapé sempre visível: quem só lê também precisa do Fechar. */}
      {(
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
            <button type="button" className={p.botao} onClick={() => onFechar(false)} title="Fecha sem salvar o que foi digitado">
              <Close size={16} /> Fechar
            </button>
            {/* Chaves diferentes (30/11/2026): sem elas o React reaproveita o MESMO botão e só troca o type para
                submit durante o clique em "Editar baixa"; o navegador então enviava o formulário, que salvava e fechava. */}
            {!podeEditar ? null : lancada && !editando ? (
              <button key="editar" type="button" className={p.botao} onClick={() => { setEditando(true); setOk(null); }}>
                <Edit size={16} /> Editar baixa
              </button>
            ) : (
              <button key="salvar" type="submit" className={p.botaoPrim}>
                <Checkmark size={16} /> Salvar baixa
              </button>
            )}
          </div>
        </div>
      )}
    </form>
  );
}

/**
 * Separar notas (03/12/2026), opcional e discreto: as notas marcadas viram uma parte do agendamento, com
 * horários, baixa e situação próprios (vieram em outro caminhão; ou não vieram: marque a parte como Não
 * entregue). Numa parte, "Juntar de novo" devolve as notas ao agendamento original.
 */
function SepararNotas({ a }: { a: Agendamento }) {
  const { atualizarPeriodo } = useDadosAgendamento();
  const [aberto, setAberto] = useState(false);
  const [marcadas, setMarcadas] = useState<number[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const podeSeparar = a.notas.length > 1 && a.estado !== 'cancelado';
  const ehParte = a.parteDe != null;
  if (!podeSeparar && !ehParte) return null;

  const executar = async (acao: () => Promise<{ id: number } | { erro: string }>) => {
    setOcupado(true);
    setErro('');
    try {
      const r = await chamarAcao(acao);
      if ('erro' in r) setErro(r.erro);
      else {
        await atualizarPeriodo(a.dataAgenda, a.dataAgenda);
        setAberto(false);
        setMarcadas([]);
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro.');
    }
    setOcupado(false);
  };

  return (
    <>
      {podeSeparar && (
        <button type="button" className={s.botaoBase} onClick={() => setAberto(!aberto)} title="Notas que vieram em outro caminhão ou não vieram">
          Separar notas
        </button>
      )}
      {ehParte && (
        <button
          type="button"
          className={s.botaoBase}
          disabled={ocupado}
          onClick={() => window.confirm(`Juntar as notas desta parte de volta ao agendamento ${a.senha}? Os horários e a baixa desta parte são apagados.`) && executar(() => juntarParte(a.id))}
          title="Desfaz a separação: as notas voltam para o agendamento original"
        >
          Juntar de novo
        </button>
      )}
      {erro && !aberto && <span className={s.statusWms} data-erro=""> {erro}</span>}
      {aberto && (
        <div className={s.separar}>
          <span className={p.dica}>Marque as notas que vieram em outro caminhão ou não vieram. Elas viram uma parte deste agendamento, com horários e baixa próprios; a que não veio, marque como Não entregue na linha dela.</span>
          {a.notas.map((n, i) => (
            <label key={i} className={p.check}>
              <input type="checkbox" checked={marcadas.includes(i)} onChange={(e) => setMarcadas((m) => (e.target.checked ? [...m, i] : m.filter((x) => x !== i)))} />
              <span className="mono">NF {n.nfNumero || '—'}</span>
              <span className={p.dica}>
                OC {n.ordemCompra || '—'} · {fmtNum(n.quantidade)} vol.{n.horaInicioContagem ? ` · contagem ${n.horaInicioContagem}` : ''}
              </span>
            </label>
          ))}
          {erro && <span className={s.statusWms} data-erro="">{erro}</span>}
          <span className={s.acoesLinha} style={{ justifyContent: 'flex-start' }}>
            <button type="button" className={s.acaoLinha} disabled={ocupado || !marcadas.length || marcadas.length === a.notas.length} onClick={() => executar(() => separarNotas(a.id, marcadas))}>
              {ocupado ? 'Separando…' : 'Separar as marcadas'}
            </button>
            <button type="button" className={s.acaoLinha} onClick={() => setAberto(false)}>
              Fechar
            </button>
          </span>
        </div>
      )}
    </>
  );
}
