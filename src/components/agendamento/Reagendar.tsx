'use client';

import { EventSchedule } from '@carbon/icons-react';
import { useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { fmtData, situacaoExibida, somarDias } from '@/lib/agendamento/regras';
import type { Agendamento } from '@/lib/agendamento/tipos';
import s from './agendamento.module.css';

/** Situação exibida (com "Sem baixa" calculado) e marca de quantas vezes foi reagendado. */
export function Situacao({ a, hoje }: { a: Agendamento; hoje: string }) {
  const sit = situacaoExibida(a, hoje);
  return (
    <span className={s.situacaoCelula}>
      <span className={s.situacao} data-tom={sit.tom}>
        {sit.texto}
      </span>
      {a.reagendamentos.length > 0 && (
        <span className={s.reagendado} title={`Datas anteriores: ${a.reagendamentos.map(fmtData).join(', ')}`}>
          Reagendado{a.reagendamentos.length > 1 ? ` ${a.reagendamentos.length}x` : ''}
        </span>
      )}
    </span>
  );
}

/** Aplica o reagendamento: nova data, a anterior vai para o histórico, volta a "aguardando". */
export const reagendar = (a: Agendamento, novaData: string): Agendamento => ({
  ...a,
  reagendamentos: [...a.reagendamentos, a.dataAgenda],
  dataAgenda: novaData,
  estado: 'agendado',
  estadoCarga: 'aguardando',
  recebimento: null,
});

/**
 * Reagendar: carga sem baixa cujo dia passou ganha nova data. Formulário curto em linha
 * (data + confirmar), usado no painel da Agenda e na lista "aguardando baixa" do Recebimento.
 */
export function FormReagendar({ a, hoje, onConfirmar, onVoltar }: { a: Agendamento; hoje: string; onConfirmar: (novo: Agendamento) => void; onVoltar: () => void }) {
  const [data, setData] = useState(a.dataAgenda >= hoje ? somarDias(a.dataAgenda, 1) : hoje);
  const valida = data >= hoje && data !== a.dataAgenda;
  return (
    <span className={s.confirmar}>
      Reagendar {a.senha} de {fmtData(a.dataAgenda)} para
      <input type="date" value={data} min={hoje} onChange={(e) => setData(e.target.value)} className={s.dataCurta} aria-label="Nova data" />
      <button type="button" className={p.botaoPrim} disabled={!valida} onClick={() => onConfirmar(reagendar(a, data))}>
        <EventSchedule size={16} /> Confirmar
      </button>
      <button type="button" className={p.botao} onClick={onVoltar}>
        Voltar
      </button>
    </span>
  );
}
