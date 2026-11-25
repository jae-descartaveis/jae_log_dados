'use client';

import { Checkmark, Close, DeliveryTruck, Edit, TrashCan, WarningAlt } from '@carbon/icons-react';
import { useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { diaSemana, fmtData, fmtMoeda, fmtNum, NOME_CANAL, NOME_CARGA, NOME_SOLICITANTE } from '@/lib/agendamento/regras';
import type { Agendamento, Cadastros, Recebimento } from '@/lib/agendamento/tipos';
import { Situacao } from './Agenda';
import s from './agendamento.module.css';

const Item = ({ r, v, mono }: { r: string; v: React.ReactNode; mono?: boolean }) => (
  <div>
    <dt>{r}</dt>
    <dd className={mono ? 'mono' : undefined}>{v === null || v === undefined || v === '' ? '—' : v}</dd>
  </div>
);

/**
 * Detalhe de um agendamento (painel lateral). Junta o que no sistema atual fica em duas telas:
 * os dados do agendamento e a baixa no Recebimento.
 */
export function DetalheAgendamento({
  a,
  cadastros,
  podeEditar,
  hoje,
  onFechar,
  onEditar,
  onSalvar,
  onExcluir,
}: {
  a: Agendamento;
  cadastros: Cadastros;
  podeEditar: boolean;
  hoje: string;
  onFechar: () => void;
  onEditar: () => void;
  onSalvar: (a: Agendamento) => void;
  onExcluir: () => void;
}) {
  const [recebendo, setRecebendo] = useState(false);
  const [confirmar, setConfirmar] = useState<'excluir' | 'cancelar' | 'falta' | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const aberto = a.estado === 'agendado';

  const registrar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const t = (k: string) => String(f.get(k) ?? '').trim();
    const n = (k: string) => (t(k) === '' ? null : Number(t(k).replace(/\./g, '').replace(',', '.')));
    if (!t('horaEntrada') || !t('conferente')) {
      setErro('Informe ao menos a hora de entrada e o conferente.');
      return;
    }
    const r: Recebimento = {
      data: t('data') || hoje,
      tipoRecebimento: t('tipoRecebimento'),
      conferente: t('conferente'),
      placa: t('placa').toUpperCase(),
      horaEntrada: t('horaEntrada'),
      horaInicioDescarga: t('horaInicioDescarga'),
      horaFimDescarga: t('horaFimDescarga'),
      pallets: n('pallets'),
      nfeValorTotal: n('nfeValorTotal'),
    };
    const terminou = Boolean(r.horaFimDescarga);
    onSalvar({ ...a, recebimento: r, estado: terminou ? 'recebido' : a.estado, estadoCarga: terminou ? 'recebida' : 'em_descarga' });
    setRecebendo(false);
    setErro(null);
  };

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
            <Situacao estado={a.estado} />
            <div className={p.dica} style={{ marginTop: 4 }}>
              Carga: {NOME_CARGA[a.estadoCarga]}
            </div>
          </div>
        </div>

        <fieldset className={s.secao} style={{ display: 'block' }}>
          <legend className="rotulo">Pedido e entrega</legend>
          <dl className={s.detalhes}>
            <div className={s.inteira}>
              <dt>Fornecedor</dt>
              <dd>{a.fornecedor}</dd>
            </div>
            <Item r="Ordem de compra" v={a.ordemCompra} mono />
            <Item r="Comprador" v={a.comprador} />
            <Item r="Data agendada" v={`${fmtData(a.dataAgenda)}, ${diaSemana(a.dataAgenda)}`} />
            <Item r="Data do contato" v={fmtData(a.dataContato)} />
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

        {a.recebimento && !recebendo && (
          <fieldset className={s.secao} style={{ display: 'block' }}>
            <legend className="rotulo">Recebimento</legend>
            <dl className={s.detalhes}>
              <Item r="Data" v={fmtData(a.recebimento.data)} />
              <Item r="Conferente" v={a.recebimento.conferente} />
              <Item r="Placa" v={a.recebimento.placa} mono />
              <Item r="Tipo de recebimento" v={a.recebimento.tipoRecebimento} />
              <Item r="Entrada" v={a.recebimento.horaEntrada} mono />
              <Item r="Descarga" v={`${a.recebimento.horaInicioDescarga || '—'} às ${a.recebimento.horaFimDescarga || '—'}`} mono />
              <Item r="Pallets" v={a.recebimento.pallets} mono />
              <Item r="Valor total da NF-e" v={a.recebimento.nfeValorTotal !== null ? fmtMoeda(a.recebimento.nfeValorTotal) : null} mono />
            </dl>
          </fieldset>
        )}

        {recebendo && (
          <form id="form-recebimento" onSubmit={registrar} noValidate>
            <fieldset className={s.secao}>
              <legend className="rotulo">Registrar recebimento</legend>
              <label>
                <span className="rotulo">Data</span>
                <input name="data" type="date" defaultValue={a.recebimento?.data ?? hoje} />
              </label>
              <label>
                <span className={`rotulo ${s.obrigatorio}`}>Conferente</span>
                <select name="conferente" defaultValue={a.recebimento?.conferente ?? ''}>
                  <option value="">Escolha</option>
                  {cadastros.conferentes.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="rotulo">Placa</span>
                <input name="placa" defaultValue={a.recebimento?.placa} className="mono" maxLength={8} style={{ textTransform: 'uppercase' }} />
              </label>
              <label>
                <span className="rotulo">Tipo de recebimento</span>
                <select name="tipoRecebimento" defaultValue={a.recebimento?.tipoRecebimento ?? cadastros.tiposRecebimento[0]}>
                  {cadastros.tiposRecebimento.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className={`rotulo ${s.obrigatorio}`}>Hora de entrada</span>
                <input name="horaEntrada" type="time" defaultValue={a.recebimento?.horaEntrada} />
              </label>
              <label>
                <span className="rotulo">Pallets</span>
                <input name="pallets" defaultValue={a.recebimento?.pallets ?? ''} inputMode="numeric" className="mono" />
              </label>
              <label>
                <span className="rotulo">Início da descarga</span>
                <input name="horaInicioDescarga" type="time" defaultValue={a.recebimento?.horaInicioDescarga} />
              </label>
              <label>
                <span className="rotulo">Fim da descarga</span>
                <input name="horaFimDescarga" type="time" defaultValue={a.recebimento?.horaFimDescarga} />
              </label>
              <label className={s.inteira}>
                <span className="rotulo">Valor total da NF-e (R$)</span>
                <input
                  name="nfeValorTotal"
                  defaultValue={a.recebimento?.nfeValorTotal ?? (a.nfValor !== null ? String(a.nfValor).replace('.', ',') : '')}
                  inputMode="decimal"
                  className="mono"
                />
              </label>
              <p className={`${p.dica} ${s.inteira}`}>Sem o fim da descarga, a carga fica como "Em descarga". Com ele, o agendamento passa a Recebido.</p>
            </fieldset>
          </form>
        )}
      </div>

      {podeEditar && (
        <footer className={p.rodape}>
          {erro && (
            <div className={p.erro}>
              <WarningAlt size={16} /> {erro}
            </div>
          )}
          {confirmar ? (
            <div className={s.confirmar}>
              {confirmar === 'excluir' && `Excluir o agendamento ${a.senha}? Ele some da agenda.`}
              {confirmar === 'cancelar' && `Cancelar o agendamento ${a.senha}? Ele continua na lista, riscado.`}
              {confirmar === 'falta' && `Marcar que o fornecedor não compareceu?`}
              <button
                className={confirmar === 'excluir' ? s.botaoPerigo : p.botaoPrim}
                onClick={() => {
                  if (confirmar === 'excluir') onExcluir();
                  else onSalvar({ ...a, estado: confirmar === 'cancelar' ? 'cancelado' : 'nao_compareceu' });
                  setConfirmar(null);
                }}
              >
                Confirmar
              </button>
              <button className={p.botao} onClick={() => setConfirmar(null)}>
                Voltar
              </button>
            </div>
          ) : recebendo ? (
            <div className={p.botoes}>
              <button className={p.botao} onClick={() => setRecebendo(false)}>
                Cancelar
              </button>
              <button type="submit" form="form-recebimento" className={p.botaoPrim}>
                <Checkmark size={16} /> Salvar recebimento
              </button>
            </div>
          ) : (
            <div className={p.botoes} style={{ flexWrap: 'wrap' }}>
              <div className={s.botoesEsq}>
                <button className={s.botaoPerigo} onClick={() => setConfirmar('excluir')} title="Excluir">
                  <TrashCan size={16} /> Excluir
                </button>
                {aberto && (
                  <>
                    <button className={p.botao} onClick={() => setConfirmar('cancelar')}>
                      Cancelar
                    </button>
                    <button className={p.botao} onClick={() => setConfirmar('falta')}>
                      Não compareceu
                    </button>
                  </>
                )}
              </div>
              <button className={p.botao} onClick={onEditar}>
                <Edit size={16} /> Editar
              </button>
              {a.estado !== 'cancelado' && (
                <button className={p.botaoPrim} onClick={() => setRecebendo(true)}>
                  <DeliveryTruck size={16} /> {a.recebimento ? 'Editar recebimento' : 'Registrar recebimento'}
                </button>
              )}
            </div>
          )}
        </footer>
      )}
    </div>
  );
}
