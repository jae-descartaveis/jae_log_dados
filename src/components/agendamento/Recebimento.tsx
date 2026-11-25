'use client';

import { ArrowLeft, Checkmark, ChevronLeft, ChevronRight, EventSchedule, Information, WarningAlt } from '@carbon/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { calculoRecebimento, diaSemana, fmtData, fmtMin, fmtNum, semBaixa, somarDias, totaisNotas } from '@/lib/agendamento/regras';
import type { Agendamento, Recebimento as TRecebimento } from '@/lib/agendamento/tipos';
import { useDadosAgendamento } from './DadosAgendamento';
import { Item, TabelaNotas } from './DetalheAgendamento';
import { FormReagendar, Situacao } from './Reagendar';
import s from './agendamento.module.css';

const URL = '/agendamento/recebimento';

/** OCs e NFs das notas, sem repetir (as notas de um carro costumam ter a mesma OC). */
const ocs = (a: Agendamento) => [...new Set(a.notas.map((n) => n.ordemCompra))].join(', ');
const nfs = (a: Agendamento) => a.notas.map((n) => n.nfNumero).filter(Boolean).join(', ') || '—';

/**
 * RECEBIMENTO (baixa): tela própria, como no sistema atual. A baixa é lançada NO DIA SEGUINTE ao da
 * entrega, por isso a tela abre em "ontem" e lista o que daquele dia ainda aguarda baixa.
 * Chega-se aqui também marcando uma linha na Agenda e clicando em Recebimento: o bloco do agendamento
 * vem preenchido. Carga que não chegou é reagendada (nova data).
 */
export function Recebimento({ agendamentoId, podeEditar }: { agendamentoId: number | null; podeEditar: boolean }) {
  const { hoje, lista, salvar } = useDadosAgendamento();
  const router = useRouter();
  const a = agendamentoId !== null ? lista.find((x) => x.id === agendamentoId) ?? null : null;
  const ontem = somarDias(hoje, -1);
  // Vindo da Agenda, abre no dia daquele agendamento; senão, em ontem (a baixa é do dia anterior).
  const [dia, setDia] = useState(a?.dataAgenda ?? ontem);
  const [reagendandoId, setReagendandoId] = useState<number | null>(null);

  const aguardando = lista.filter((x) => x.dataAgenda === dia && x.estado === 'agendado').sort((x, y) => x.fornecedor.localeCompare(y.fornecedor, 'pt-BR'));
  const baixas = lista
    .filter((x) => x.recebimento?.data === dia)
    .sort((x, y) => (x.recebimento!.horaEntrada || '').localeCompare(y.recebimento!.horaEntrada || ''));
  const anteriores = lista.filter((x) => semBaixa(x, hoje) && x.dataAgenda < dia);
  const maisAntigo = anteriores.reduce<string | null>((m, x) => (m === null || x.dataAgenda < m ? x.dataAgenda : m), null);
  const abrir = (id: number) => router.push(`${URL}?agendamento=${id}`);

  return (
    <main className={s.pagina}>
      <div className={s.cabecalho}>
        <div>
          <h1 className={s.titulo}>Recebimento</h1>
          <p className={s.sub}>Baixa, no dia seguinte, das cargas agendadas que de fato chegaram. As que não chegaram são reagendadas.</p>
        </div>
        <div className={s.acoes}>
          <Link href="/agendamento" className={p.botao}>
            <ArrowLeft size={16} /> Voltar à agenda
          </Link>
        </div>
      </div>

      <div className={s.prototipo}>
        <Information size={16} /> Protótipo visual com dados fictícios. As alterações valem só enquanto a guia estiver aberta e nada é gravado.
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
            {dia !== ontem && (
              <button className={p.botao} style={{ marginLeft: 8 }} onClick={() => setDia(ontem)}>
                Ontem
              </button>
            )}
            <span className={s.diaSemana}>{diaSemana(dia)}</span>
          </span>
        </label>
        <span className={s.rodapeTabela} style={{ marginLeft: 'auto', alignSelf: 'center' }}>
          {aguardando.length} aguardando baixa · {baixas.length} baixa(s) lançada(s)
        </span>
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
        <h2 className="rotulo">Aguardando baixa em {fmtData(dia)}</h2>
        <div className={s.tabelaCaixa} style={{ minHeight: 0, maxHeight: 300 }}>
          <table className={s.tabela}>
            <thead>
              <tr>
                {['Senha', 'Fornecedor', 'Notas', 'OC', 'NF', 'Volumes', 'Portão', 'Situação', ''].map((c, i) => (
                  <th key={i} data-num={c === 'Volumes' || c === 'Notas' || undefined}>
                    <button tabIndex={-1}>{c}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {aguardando.map((x) => (
                <Fragment key={x.id}>
                  <tr data-selecionado={x.id === a?.id} data-sem-baixa={semBaixa(x, hoje)} onClick={() => abrir(x.id)}>
                    <td className="mono">{x.senha}</td>
                    <td className={s.fornecedor} title={x.fornecedor}>
                      {x.fornecedor}
                    </td>
                    <td data-num>{x.notas.length}</td>
                    <td className="mono">{ocs(x)}</td>
                    <td className="mono">{nfs(x)}</td>
                    <td data-num>{fmtNum(totaisNotas(x.notas).volumes)}</td>
                    <td>{x.local}</td>
                    <td>
                      <Situacao a={x} hoje={hoje} />
                    </td>
                    <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'right' }}>
                      {podeEditar && (
                        <span style={{ display: 'inline-flex', gap: 4 }}>
                          <button className={s.acaoLinha} onClick={() => abrir(x.id)}>
                            <Checkmark size={16} /> Dar baixa
                          </button>
                          <button className={s.acaoLinha} onClick={() => setReagendandoId(reagendandoId === x.id ? null : x.id)}>
                            <EventSchedule size={16} /> Reagendar
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                  {reagendandoId === x.id && (
                    <tr data-linha-acao>
                      <td colSpan={9} style={{ padding: '6px 10px', background: 'var(--amarelo-bg)' }}>
                        <FormReagendar
                          a={x}
                          hoje={hoje}
                          onConfirmar={async (novo) => {
                            try {
                              await salvar(novo);
                            } catch (e) {
                              alert(e instanceof Error ? e.message : 'Erro ao reagendar.');
                              return;
                            }
                            setReagendandoId(null);
                            if (agendamentoId === x.id) router.push(URL);
                          }}
                          onVoltar={() => setReagendandoId(null)}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          {aguardando.length === 0 && <div className={s.vazio}>Nada aguardando baixa neste dia.</div>}
        </div>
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
            Clique em <strong>Dar baixa</strong> numa linha acima (ou marque a linha na <Link href="/agendamento">Agenda</Link> e clique em Recebimento) para lançar
            o recebimento.
          </p>
        )
      )}

      <section className={s.bloco}>
        <h2 className="rotulo">Baixas lançadas em {fmtData(dia)}</h2>
        <div className={s.tabelaCaixa} style={{ minHeight: 0 }}>
          <table className={s.tabela}>
            <thead>
              <tr>
                {['Senha', 'Fornecedor', 'NF', 'Valor NF-e', 'Entrada', 'Início desc.', 'Fim desc.', 'Espera', 'Descarga', 'Total', 'Conferente'].map((c) => (
                  <th key={c} data-num={['Valor NF-e', 'Espera', 'Descarga', 'Total'].includes(c) || undefined}>
                    <button tabIndex={-1}>{c}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {baixas.map((x) => {
                const r = x.recebimento!;
                const k = calculoRecebimento(r, x.previsaoMin);
                return (
                  <tr key={x.id} data-selecionado={x.id === a?.id} onClick={() => abrir(x.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && abrir(x.id)}>
                    <td className="mono">{x.senha}</td>
                    <td className={s.fornecedor} title={x.fornecedor}>
                      {x.fornecedor}
                    </td>
                    <td className="mono">{nfs(x)}</td>
                    <td data-num>{r.nfeValorTotal !== null ? fmtNum(r.nfeValorTotal, 2) : '—'}</td>
                    <td className="mono">{r.horaEntrada || '—'}</td>
                    <td className="mono">{r.horaInicioDescarga || '—'}</td>
                    <td className="mono">{r.horaFimDescarga || '—'}</td>
                    <td data-num>{k.espera !== null ? fmtMin(k.espera) : '—'}</td>
                    <td data-num data-acima={k.diferencaPrevisao !== null && k.diferencaPrevisao > 0 ? true : undefined} title={k.diferencaPrevisao !== null ? `Previsão: ${fmtMin(x.previsaoMin!)}` : undefined}>
                      {k.descarga !== null ? fmtMin(k.descarga) : '—'}
                    </td>
                    <td data-num>{k.total !== null ? fmtMin(k.total) : '—'}</td>
                    <td>{r.conferente}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {baixas.length === 0 && <div className={s.vazio}>Nenhuma baixa lançada para este dia.</div>}
        </div>
      </section>
    </main>
  );
}

/** Campos da chegada da carga + bloco do agendamento (somente leitura), já preenchidos a partir da linha escolhida. */
function FormRecebimento({ a, podeEditar }: { a: Agendamento; podeEditar: boolean }) {
  const { hoje, cadastros, salvar } = useDadosAgendamento();
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const r = a.recebimento;
  const futuro = a.dataAgenda >= hoje && !r;
  // Cálculo do recebimento (25/11/2026): espera, descarga, total e comparação com a previsão, ao vivo.
  const [horas, setHoras] = useState({ horaEntrada: r?.horaEntrada ?? '', horaInicioDescarga: r?.horaInicioDescarga ?? '', horaFimDescarga: r?.horaFimDescarga ?? '' });
  const calc = calculoRecebimento(horas, a.previsaoMin);

  const enviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const t = (k: string) => String(f.get(k) ?? '').trim();
    const n = (k: string) => (t(k) === '' ? null : Number(t(k).replace(/\./g, '').replace(',', '.')));
    if (!t('horaEntrada') || !t('conferente')) {
      setErro('Informe ao menos a hora de entrada e o conferente.');
      setOk(null);
      return;
    }
    const novo: TRecebimento = {
      data: t('data') || a.dataAgenda,
      tipoCarga: t('tipoCarga'),
      local: t('local'),
      tipoRecebimento: t('tipoRecebimento'),
      conferente: t('conferente'),
      horaEntrada: t('horaEntrada'),
      horaInicioDescarga: t('horaInicioDescarga'),
      horaFimDescarga: t('horaFimDescarga'),
      nfeValorTotal: n('nfeValorTotal'),
    };
    const terminou = Boolean(novo.horaFimDescarga);
    try {
      await salvar({ ...a, recebimento: novo, estado: terminou ? 'recebido' : 'agendado', estadoCarga: terminou ? 'recebida' : 'em_descarga' });
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar a baixa.');
      setOk(null);
      return;
    }
    setErro(null);
    setOk(terminou ? `Baixa lançada. Agendamento ${a.senha} passou a Recebido.` : `Recebimento salvo sem o fim da descarga: a carga do agendamento ${a.senha} fica "Em descarga".`);
  };

  return (
    <form onSubmit={enviar} className={s.recebimento} noValidate>
      {futuro && (
        <div className={s.avisoPendente} style={{ margin: 0 }}>
          <Information size={16} />
          <span>Este agendamento é para {a.dataAgenda === hoje ? 'hoje' : fmtData(a.dataAgenda)}. A baixa normalmente é lançada no dia seguinte à entrega.</span>
        </div>
      )}
      <fieldset className={`${s.secao} ${s.secao4}`} disabled={!podeEditar}>
        <legend className="rotulo">Dados do recebimento</legend>
        <label>
          <span className="rotulo">Data do recebimento</span>
          <input name="data" type="date" defaultValue={r?.data ?? a.dataAgenda} />
        </label>
        <label>
          <span className="rotulo">Tipo de carga</span>
          <select name="tipoCarga" defaultValue={r?.tipoCarga ?? a.tipoCarga}>
            {cadastros.tiposCarga.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="rotulo">Local de recebimento</span>
          <select name="local" defaultValue={r?.local ?? a.local}>
            {cadastros.locais.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="rotulo">Tipo de recebimento</span>
          <select name="tipoRecebimento" defaultValue={r?.tipoRecebimento ?? cadastros.tiposRecebimento[0]}>
            {cadastros.tiposRecebimento.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="rotulo">Valor total da NF-e (R$)</span>
          <input name="nfeValorTotal" defaultValue={r?.nfeValorTotal != null ? String(r.nfeValorTotal).replace('.', ',') : ''} inputMode="decimal" className="mono" />
        </label>
        <label>
          <span className={`rotulo ${s.obrigatorio}`}>Hora de entrada da NF-e</span>
          <input name="horaEntrada" type="time" defaultValue={r?.horaEntrada} autoFocus onChange={(e) => setHoras((h) => ({ ...h, horaEntrada: e.target.value }))} />
        </label>
        <label>
          <span className="rotulo">Início da descarga</span>
          <input name="horaInicioDescarga" type="time" defaultValue={r?.horaInicioDescarga} onChange={(e) => setHoras((h) => ({ ...h, horaInicioDescarga: e.target.value }))} />
        </label>
        <label>
          <span className="rotulo">Fim da descarga</span>
          <input name="horaFimDescarga" type="time" defaultValue={r?.horaFimDescarga} onChange={(e) => setHoras((h) => ({ ...h, horaFimDescarga: e.target.value }))} />
        </label>
        <label>
          <span className={`rotulo ${s.obrigatorio}`}>Conferente</span>
          <select name="conferente" defaultValue={r?.conferente ?? ''}>
            <option value="">Escolha</option>
            {cadastros.conferentes.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </fieldset>

      <fieldset className={`${s.secao} ${s.secao4}`} style={{ display: 'grid' }}>
        <legend className="rotulo">Cálculo do recebimento</legend>
        <div className={s.calc}>
          <span className="rotulo">Espera no pátio</span>
          <strong>{calc.espera !== null ? fmtMin(calc.espera) : '—'}</strong>
          <span className={p.dica}>entrada → início da descarga</span>
        </div>
        <div className={s.calc}>
          <span className="rotulo">Tempo de descarga</span>
          <strong>{calc.descarga !== null ? fmtMin(calc.descarga) : '—'}</strong>
          <span className={p.dica}>início → fim da descarga</span>
        </div>
        <div className={s.calc}>
          <span className="rotulo">Tempo total</span>
          <strong>{calc.total !== null ? fmtMin(calc.total) : '—'}</strong>
          <span className={p.dica}>entrada → fim da descarga</span>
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
          <Item r="Situação" v={<Situacao a={a} hoje={hoje} />} />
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
          <span className={p.dica}>Sem o fim da descarga, a carga fica "Em descarga". Com ele, o agendamento passa a Recebido.</span>
          <div className={p.botoes}>
            <Link href={URL} className={p.botao}>
              Limpar
            </Link>
            <button type="submit" className={p.botaoPrim}>
              <Checkmark size={16} /> Salvar baixa
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
