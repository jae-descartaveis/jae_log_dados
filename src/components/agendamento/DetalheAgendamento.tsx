'use client';

import { Close, DeliveryTruck, Edit, EventSchedule, TrashCan } from '@carbon/icons-react';
import { useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { diaSemana, fmtData, fmtMoeda, fmtNum, NOME_CANAL, NOME_CARGA, NOME_SOLICITANTE } from '@/lib/agendamento/regras';
import type { Agendamento } from '@/lib/agendamento/tipos';
import { FormReagendar, Situacao } from './Reagendar';
import s from './agendamento.module.css';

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
  const aberto = a.estado === 'agendado';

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
              Carga: {NOME_CARGA[a.estadoCarga]}
            </div>
          </div>
        </div>

        <fieldset className={s.secao} style={{ display: 'block' }}>
          <legend className="rotulo">Pedido e entrega</legend>
          <dl className={s.detalhes}>
            <Item r="Fornecedor" v={a.fornecedor} inteira />
            <Item r="Ordem de compra" v={a.ordemCompra} mono />
            <Item r="Comprador" v={a.comprador} />
            <Item r="Data agendada" v={`${fmtData(a.dataAgenda)}, ${diaSemana(a.dataAgenda)}`} />
            <Item r="Data do contato" v={fmtData(a.dataContato)} />
            {a.reagendamentos.length > 0 && <Item r="Datas anteriores (reagendado)" v={a.reagendamentos.map(fmtData).join(', ')} inteira />}
            <Item r="Local" v={a.local} />
            <Item r="Previsão de descarga" v={a.previsaoMin ? `${a.previsaoMin} min` : null} />
            <Item r="Veículo" v={a.tipoVeiculo} />
            <Item r="Tipo de carga" v={a.tipoCarga} />
          </dl>
        </fieldset>

        <fieldset className={s.secao} style={{ display: 'block' }}>
          <legend className="rotulo">Carga e nota fiscal</legend>
          <dl className={s.detalhes}>
            <Item r="Produto" v={a.tipoProduto} />
            <Item r="Volumes" v={fmtNum(a.quantidade)} mono />
            <Item r="Peso" v={a.pesoKg ? `${fmtNum(a.pesoKg, 2)} kg` : null} mono />
            <Item r="NF" v={a.nfNumero} mono />
            <Item r="Valor da NF" v={a.nfValor !== null ? fmtMoeda(a.nfValor) : null} mono />
            <Item r="XML" v={a.xml ? 'Recebido' : 'Não recebido'} />
            <Item r="Solicitado por" v={`${NOME_SOLICITANTE[a.solicitante]} (${NOME_CANAL[a.canal]})`} />
          </dl>
        </fieldset>

        {a.recebimento && (
          <fieldset className={s.secao} style={{ display: 'block' }}>
            <legend className="rotulo">Recebimento</legend>
            <dl className={s.detalhes}>
              <Item r="Data" v={fmtData(a.recebimento.data)} />
              <Item r="Conferente" v={a.recebimento.conferente} />
              <Item r="Placa" v={a.recebimento.placa} mono />
              <Item r="Entrada" v={a.recebimento.horaEntrada} mono />
              <Item r="Descarga" v={`${a.recebimento.horaInicioDescarga || '—'} às ${a.recebimento.horaFimDescarga || '—'}`} mono />
              <Item r="Pallets" v={a.recebimento.pallets} mono />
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
