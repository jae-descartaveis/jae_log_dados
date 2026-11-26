'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { LinhaEquipe } from '@/lib/agendamento/tipos';
import type { ResultadoSincronizacao } from '@/lib/agendamento/wms';
import s from './agendamento.module.css';

const INTERVALO_MS = 60_000;

export type RespostaWms = ResultadoSincronizacao & { equipe: LinhaEquipe[] };

/**
 * Enquanto a tela estiver aberta, pede ao servidor a sincronização com o WMS do dia a cada minuto
 * (o servidor consulta o WMS no máximo uma vez por minuto). Se algo mudou, recarrega os dados da tela.
 * A resposta traz também a equipe de hoje; `recarregar` pede de novo na hora (ex.: depois de mudar a equipe).
 * `ativo` = false não consulta (ex.: segunda chamada desnecessária).
 */
export function useSincronizacaoWms(dia: string, ativo = true): { res: RespostaWms | null; recarregar: () => Promise<void> } {
  const router = useRouter();
  const [res, setRes] = useState<RespostaWms | null>(null);
  const recarregar = useCallback(async () => {
    try {
      const r = await fetch(`/api/agendamento/wms?data=${dia}`, { method: 'POST' });
      if (!r.ok) return;
      const j = (await r.json()) as RespostaWms;
      setRes(j);
      if (j.atualizadas > 0) router.refresh();
    } catch {
      /* sem rede: tenta no próximo minuto */
    }
  }, [dia, router]);
  useEffect(() => {
    if (!ativo) return;
    recarregar();
    const t = setInterval(recarregar, INTERVALO_MS);
    return () => clearInterval(t);
  }, [ativo, recarregar]);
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
