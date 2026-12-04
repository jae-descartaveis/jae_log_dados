'use client';

import { ChevronDown, ChevronRight, Close, Copy, DeliveryTruck, Edit, EventSchedule, TrashCan } from '@carbon/icons-react';
import { Fragment, useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { calculoRecebimento, diaSemana, etapaCarga, fmtData, fmtMin, fmtNum, HORARIOS, INICIO_NFE, NOME_ETAPA, parteDoAgendamento, totaisNotas } from '@/lib/agendamento/regras';
import type { Agendamento, Nota } from '@/lib/agendamento/tipos';
import { ItensNfe } from './ItensNfe';
import { FormReagendar, Situacao } from './Reagendar';
import s from './agendamento.module.css';

/**
 * Notas do agendamento, só leitura (painel da Agenda e bloco do Recebimento). Com fornecedor e data, o número
 * da NF abre os itens da NF-e vindos da contabilidade (02/12/2026).
 */
export function TabelaNotas({
  notas,
  fornecedor,
  dataAgenda,
  devolucao,
}: {
  notas: Nota[];
  fornecedor?: string;
  dataAgenda?: string;
  /** Só na baixa do Recebimento, para quem não é leitor: botão Devolução de Item nos itens (04/12/2026). */
  devolucao?: { agendamentoId: number };
}) {
  const t = totaisNotas(notas);
  const [aberta, setAberta] = useState<number | null>(null);
  const colunas = notas.length > 1 ? 8 : 7;
  // Só agendamentos a partir de INICIO_NFE (sem retroativos, 02/12/2026).
  const podeAbrir = (n: Nota) => !!(n.nfNumero && /\d/.test(n.nfNumero) && fornecedor !== undefined && dataAgenda && dataAgenda >= INICIO_NFE);
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className={s.notas}>
        <thead>
          <tr>
            <th>OC</th>
            <th>NF</th>
            <th>Produto</th>
            <th data-num>Volumes</th>
            <th data-num>Peso (kg)</th>
            {notas.length > 1 && <th data-num>Tempo (min)</th>}
            <th>XML</th>
            <th title="Do WMS: primeiro e último produto lançados">Contagem (WMS)</th>
          </tr>
        </thead>
        <tbody>
          {notas.map((n, i) => (
            <Fragment key={i}>
              <tr>
                <td className="mono">{n.ordemCompra}</td>
                <td className="mono">
                  {podeAbrir(n) ? (
                    <button
                      type="button"
                      className={s.nfeAbrir}
                      aria-expanded={aberta === i}
                      onClick={() => setAberta(aberta === i ? null : i)}
                      title={aberta === i ? 'Fechar os itens da nota' : 'Ver os itens da nota (contabilidade)'}
                    >
                      {aberta === i ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      {n.nfNumero}
                    </button>
                  ) : (
                    (n.nfNumero ?? '—')
                  )}
                </td>
                <td>{n.tipoProduto || '—'}</td>
                <td data-num>{fmtNum(n.quantidade)}</td>
                <td data-num>{n.pesoKg ? fmtNum(n.pesoKg, 2) : '—'}</td>
                {notas.length > 1 && <td data-num>{n.previsaoMin ?? '—'}</td>}
                <td>{n.xml ? 'Recebido' : 'Não'}</td>
                <td className="mono">
                  {n.horaInicioContagem ? `${n.horaInicioContagem} – ${n.horaFimContagem || 'em contagem'}` : '—'}
                  {n.horaFimWms && (
                    <span className={s.qtdNotas} title={`O WMS informou o fim às ${n.horaFimWms}, mas a nota ainda estava em contagem depois disso; o fim é quando o sistema a viu concluída.`}>
                      WMS {n.horaFimWms}
                    </span>
                  )}
                </td>
              </tr>
              {aberta === i && podeAbrir(n) && (
                <tr className={s.nfeLinhaAberta}>
                  <td colSpan={colunas}>
                    <ItensNfe nf={n.nfNumero!} fornecedor={fornecedor!} dataAgenda={dataAgenda!} devolucao={devolucao} />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
        {notas.length > 1 && (
          <tfoot>
            <tr>
              <td colSpan={3}>Total</td>
              <td data-num>{fmtNum(t.volumes)}</td>
              <td data-num>{fmtNum(t.pesoKg, 2)}</td>
              {notas.length > 1 && <td data-num>{notas.some((n) => n.previsaoMin != null) ? notas.reduce((s, n) => s + (n.previsaoMin ?? 0), 0) : '—'}</td>}
              <td></td>
              <td></td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export const Item = ({ r, v, mono, inteira }: { r: string; v: React.ReactNode; mono?: boolean; inteira?: boolean }) => (
  <div className={inteira ? s.inteira : undefined}>
    <dt>{r}</dt>
    <dd className={mono ? 'mono' : undefined}>{v === null || v === undefined || v === '' ? '—' : v}</dd>
  </div>
);

/**
 * Detalhe de um agendamento (painel lateral da Agenda). O recebimento é lançado na tela própria
 * (Recebimento), como no sistema atual; aqui só aparece o resumo dele, se já houver.
 */
export function DetalheAgendamento({
  a,
  hoje,
  iniciarReagendando = false,
  podeEditar,
  onFechar,
  onEditar,
  onRecebimento,
  onSalvar,
  onExcluir,
}: {
  a: Agendamento;
  hoje: string;
  iniciarReagendando?: boolean;
  podeEditar: boolean;
  onFechar: () => void;
  onEditar: () => void;
  onRecebimento: () => void;
  onSalvar: (a: Agendamento) => void;
  onExcluir: () => void;
}) {
  const [confirmar, setConfirmar] = useState<'excluir' | 'cancelar' | 'reagendar' | null>(iniciarReagendando ? 'reagendar' : null);
  // Agendado ou não entregue: ainda pode ser reagendado ou cancelado.
  const aberto = a.estado === 'agendado' || a.estado === 'nao_entregue';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <header className={p.cab}>
        <h2>Agendamento</h2>
        <button className={p.fechar} onClick={onFechar} aria-label="Fechar">
          <Close size={20} />
        </button>
      </header>

      <div className={p.corpo}>
        <div className={s.cabDetalhe}>
          <div>
            <span className="rotulo">Senha</span>
            <div className={s.senhaGrande}>{a.senha}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <Situacao a={a} hoje={hoje} />
            <div className={p.dica} style={{ marginTop: 4 }}>
              Carga: {NOME_ETAPA[etapaCarga(a)]}
            </div>
          </div>
        </div>

        <fieldset className={s.secao} style={{ display: 'block' }}>
          <legend className="rotulo">Pedido e entrega</legend>
          <dl className={s.detalhes}>
            <Item r="Fornecedor" v={a.fornecedor} inteira />
            <Item r="Comprador" v={a.comprador} />
            <Item r="Data agendada" v={`${fmtData(a.dataAgenda)}, ${diaSemana(a.dataAgenda)}`} />
            <Item r="Data do contato" v={fmtData(a.dataContato)} />
            {a.reagendamentos.length > 0 && <Item r="Datas anteriores (reagendado)" v={a.reagendamentos.map(fmtData).join(', ')} inteira />}
            {a.motivoCancelamento && <Item r={a.estado === 'cancelado' ? 'Motivo do cancelamento' : 'Observação'} v={`${a.motivoCancelamento}${a.foraIndicadores ? ' · fora dos indicadores' : ''}`} inteira />}
            <Item r="Portão / local" v={a.local} />
            <Item r="Previsão de descarga" v={a.previsaoMin ? `${a.previsaoMin} min` : null} />
            <Item r="Veículo" v={a.tipoVeiculo} />
            <Item r="Tipo de carga" v={a.tipoCarga} />
          </dl>
        </fieldset>

        <fieldset className={s.secao} style={{ display: 'block' }}>
          <legend className="rotulo">Notas fiscais ({a.notas.length})</legend>
          <TabelaNotas notas={a.notas} fornecedor={a.fornecedor} dataAgenda={a.dataAgenda} />
          <dl className={s.detalhes} style={{ marginTop: 10 }}>
            <Item r="Solicitado por" v={a.solicitante} />
            {a.solicitaOriginal && a.solicitaOriginal !== a.solicitante && <Item r="No sistema antigo" v={a.solicitaOriginal} />}
          </dl>
        </fieldset>

        {a.estado !== 'cancelado' && <MensagemFornecedor a={a} />}

        {a.recebimento && (
          <fieldset className={s.secao} style={{ display: 'block' }}>
            <legend className="rotulo">Recebimento</legend>
            <dl className={s.detalhes}>
              <Item r="Data" v={fmtData(a.recebimento.data)} />
              <Item r="Conferente" v={a.recebimento.conferente} />
              {HORARIOS.map((h) => (
                <Item key={h.campo} r={h.rotulo} v={a.recebimento![h.campo]} mono />
              ))}
              {(() => {
                const k = calculoRecebimento(a.recebimento, a.previsaoMin);
                return (
                  <>
                    <Item r="Espera no pátio" v={k.espera !== null ? fmtMin(k.espera) : null} mono />
                    <Item r="Tempo em recebimento" v={k.descarga !== null ? fmtMin(k.descarga) : null} mono />
                    <Item r="Contagem" v={k.contagem !== null ? fmtMin(k.contagem) : null} mono />
                    <Item r="Tempo de operação" v={k.total !== null ? fmtMin(k.total) : null} mono />
                    <Item
                      r="Tempo em recebimento × previsão"
                      v={k.diferencaPrevisao === null ? null : k.diferencaPrevisao > 0 ? `${fmtMin(k.diferencaPrevisao)} acima` : k.diferencaPrevisao < 0 ? `${fmtMin(-k.diferencaPrevisao)} abaixo` : 'no previsto'}
                    />
                  </>
                );
              })()}
            </dl>
          </fieldset>
        )}
      </div>

      {podeEditar && (
        <footer className={p.rodape}>
          {confirmar === 'reagendar' ? (
            <FormReagendar
              a={a}
              hoje={hoje}
              onConfirmar={(novo) => {
                onSalvar(novo);
                setConfirmar(null);
              }}
              onVoltar={() => setConfirmar(null)}
            />
          ) : confirmar ? (
            <div className={s.confirmar}>
              {confirmar === 'excluir' && `Excluir o agendamento ${a.senha}? Ele some da agenda.`}
              {confirmar === 'cancelar' && `Cancelar o agendamento ${a.senha}? Ele continua na lista, riscado.`}
              <button
                className={confirmar === 'excluir' ? s.botaoPerigo : p.botaoPrim}
                onClick={() => {
                  if (confirmar === 'excluir') onExcluir();
                  else onSalvar({ ...a, estado: 'cancelado' });
                  setConfirmar(null);
                }}
              >
                Confirmar
              </button>
              <button className={p.botao} onClick={() => setConfirmar(null)}>
                Voltar
              </button>
            </div>
          ) : (
            <div className={p.botoes} style={{ flexWrap: 'wrap' }}>
              <div className={s.botoesEsq}>
                <button className={s.botaoPerigo} onClick={() => setConfirmar('excluir')}>
                  <TrashCan size={16} /> Excluir
                </button>
                {aberto && (
                  <>
                    <button className={p.botao} onClick={() => setConfirmar('cancelar')}>
                      Cancelar
                    </button>
                    <button className={p.botao} onClick={() => setConfirmar('reagendar')}>
                      <EventSchedule size={16} /> Reagendar
                    </button>
                  </>
                )}
              </div>
              <button className={p.botao} onClick={onEditar}>
                <Edit size={16} /> Editar
              </button>
              {a.estado !== 'cancelado' && (
                <button className={p.botaoPrim} onClick={onRecebimento}>
                  <DeliveryTruck size={16} /> Recebimento
                </button>
              )}
            </div>
          )}
        </footer>
      )}
    </div>
  );
}

/**
 * Mensagem pronta de confirmação para o fornecedor (26/11/2026), com a data agendada e a senha do agendamento.
 * Os trechos entre * são negrito no WhatsApp: o texto copiado mantém os asteriscos; na tela aparecem em negrito.
 */
export const mensagemConfirmacao = (a: Pick<Agendamento, 'dataAgenda' | 'senha'>) =>
  `*Confirmando agendamento para o dia ${fmtData(a.dataAgenda)}*, segue senha ${a.senha} para ser apresentada no ato da entrega da NF.\n` +
  'Lembrando que nosso horário de recebimento é de *07 as 13hs* por ordem de chegada.\n' +
  '*Motorista e ajudantes precisam estar de calça comprida e bota.*';

/** Texto com *negrito* do WhatsApp mostrado em negrito. */
function ComNegrito({ texto }: { texto: string }) {
  return (
    <>
      {texto.split(/(\*[^*]+\*)/g).map((t, i) => (t.startsWith('*') && t.endsWith('*') && t.length > 2 ? <strong key={i}>{t.slice(1, -1)}</strong> : <span key={i}>{t}</span>))}
    </>
  );
}

function MensagemFornecedor({ a }: { a: Agendamento }) {
  const texto = mensagemConfirmacao(a);
  const [copiada, setCopiada] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      // Navegador sem permissão de área de transferência: copia pelo método antigo.
      const t = document.createElement('textarea');
      t.value = texto;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    setCopiada(true);
    setTimeout(() => setCopiada(false), 2500);
  };
  return (
    <fieldset className={s.secao} style={{ display: 'block' }}>
      <legend className="rotulo">Mensagem para o fornecedor</legend>
      <div className={s.mensagemPronta}>
        {texto.split('\n').map((linha, i) => (
          <p key={i}>
            <ComNegrito texto={linha} />
          </p>
        ))}
      </div>
      <button type="button" className={p.botao} onClick={copiar} style={{ marginTop: 8 }}>
        <Copy size={16} /> {copiada ? 'Mensagem copiada' : 'Copiar mensagem'}
      </button>
    </fieldset>
  );
}

/** "P2" ao lado da senha de um agendamento separado (03/12/2026). */
export function SeloParte({ a, lista }: { a: Agendamento; lista: Agendamento[] }) {
  const p = parteDoAgendamento(a, lista);
  if (!p) return null;
  return (
    <span className={s.qtdNotas} title={`Parte ${p.n} de ${p.total} do agendamento ${a.senha} (notas separadas no Recebimento)`}>
      P{p.n}
    </span>
  );
}
