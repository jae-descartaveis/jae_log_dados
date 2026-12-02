'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useDadosAgendamento } from './DadosAgendamento';
import type { LinhaEquipe } from '@/lib/agendamento/tipos';
import type { ResultadoSincronizacao } from '@/lib/agendamento/wms';
import s from './agendamento.module.css';

const INTERVALO_MS = 60_000;

/**
 * Horário em que as telas atualizam sozinhas (02/12/2026): segunda a sexta, das 6h às 19h em São Paulo.
 * Fora dele, e com a aba escondida, nada é buscado no servidor (o consumo da Vercel e do Supabase vinha
 * das telas abertas à noite, no domingo e em abas esquecidas). O botão Atualizar continua funcionando.
 */
export const HORARIO_ATUALIZACAO = { dias: 'segunda a sexta', de: 6, ate: 19 };

function emHorarioDeAtualizacao(): boolean {
  const partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date());
  const dia = partes.find((x) => x.type === 'weekday')?.value;
  const hora = Number(partes.find((x) => x.type === 'hour')?.value);
  return dia !== 'Sat' && dia !== 'Sun' && hora >= HORARIO_ATUALIZACAO.de && hora < HORARIO_ATUALIZACAO.ate;
}

/**
 * true enquanto a aba está visível e dentro do horário de atualização; muda na hora em que a aba volta.
 * null até o navegador responder (primeiro instante da tela).
 */
export function useAtualizacaoAtiva(): boolean | null {
  const [ativa, setAtiva] = useState<boolean | null>(null);
  useEffect(() => {
    const ver = () => setAtiva(document.visibilityState === 'visible' && emHorarioDeAtualizacao());
    ver();
    const t = setInterval(ver, 60_000);
    document.addEventListener('visibilitychange', ver);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', ver);
    };
  }, []);
  return ativa;
}

/** Texto curto para o rodapé ou subtítulo das telas que atualizam sozinhas. */
export const textoPausa = (ativa: boolean | null) =>
  ativa !== false ? '' : ` Atualização automática pausada (só com a aba visível, de ${HORARIO_ATUALIZACAO.dias}, das ${HORARIO_ATUALIZACAO.de}h às ${HORARIO_ATUALIZACAO.ate}h).`;

export type RespostaWms = ResultadoSincronizacao & { equipe: LinhaEquipe[] };

/**
 * Enquanto a tela estiver aberta, pede ao servidor a sincronização com o WMS do dia a cada minuto
 * (o servidor consulta o WMS no máximo uma vez por minuto). Se algo mudou, recarrega os dados da tela.
 * A resposta traz também a equipe de hoje; `recarregar` pede de novo na hora (ex.: depois de mudar a equipe).
 * `ativo` = false não consulta (ex.: segunda chamada desnecessária).
 */
export function useSincronizacaoWms(dia: string, ativo = true): { res: RespostaWms | null; recarregar: () => Promise<void> } {
  const { atualizarPeriodo } = useDadosAgendamento();
  const [res, setRes] = useState<RespostaWms | null>(null);
  const recarregar = useCallback(async () => {
    try {
      const r = await fetch(`/api/agendamento/wms?data=${dia}`, { method: 'POST' });
      if (!r.ok) return;
      const j = (await r.json()) as RespostaWms;
      setRes(j);
      if (j.atualizadas > 0) await atualizarPeriodo(dia, dia);
    } catch {
      /* sem rede: tenta no próximo minuto */
    }
  }, [dia, atualizarPeriodo]);
  // Só com a aba visível e no horário (useAtualizacaoAtiva); ao voltar para a aba, consulta na hora.
  // Fora do horário, consulta uma vez ao abrir a tela (para não ficar sem o status do WMS).
  const ligada = useAtualizacaoAtiva();
  const consultou = useRef(false);
  useEffect(() => {
    if (!ativo || ligada === null) return;
    if (!ligada) {
      if (!consultou.current) recarregar();
      consultou.current = true;
      return;
    }
    consultou.current = true;
    recarregar();
    const t = setInterval(recarregar, INTERVALO_MS);
    return () => clearInterval(t);
  }, [ativo, ligada, recarregar]);
  return { res, recarregar };
}

/** Linha discreta com o resultado da última consulta ao WMS. */
export function StatusWms({ res }: { res: ResultadoSincronizacao | null }) {
  if (!res) return <span className={s.statusWms}>WMS: consultando...</span>;
  const hora = new Date(res.executadoEm).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
  if (!res.ok)
    return (
      <span className={s.statusWms} data-erro>
        WMS: falhou às {hora} ({res.erro}). Tenta de novo em 1 minuto.
      </span>
    );
  return (
    <span className={s.statusWms}>
      WMS consultado às {hora}: {res.nfsWms} NF(s) em conferência, {res.nfsCasadas} ligada(s) a agendamentos do dia. Início e fim da contagem vêm daqui.
    </span>
  );
}
