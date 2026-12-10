'use client';

import { CheckmarkOutline, Close, Notification } from '@carbon/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useIntervaloVisivel } from '@/components/comum/useIntervaloVisivel';
import s from '@/components/comum/notificacoes.module.css';
import type { NotificacaoAgendamento, SistemaSino } from '@/lib/agendamento/notificacoes';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

/**
 * Sino do Agendamento (07/12/2026), na barra superior. Mostra os avisos de quem está logado, gravados no banco
 * (ex.: devolução marcada como Liberado avisa os operadores). O contador são os não lidos; abrir um aviso o marca
 * como lido. Revisa a cada minuto. Desde 10/12/2026 serve também ao Fiscal (sistema="fiscal": devolução nova para liberar).
 */
export function NotificacoesAgendamento({ sistema = 'agendamento' }: { sistema?: SistemaSino }) {
  const api = `/api/agendamento/notificacoes?sistema=${sistema}`;
  const router = useRouter();
  const [lista, setLista] = useState<NotificacaoAgendamento[] | null>(null);
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(api, { cache: 'no-store' });
      if (r.ok) setLista(((await r.json()) as { notificacoes: NotificacaoAgendamento[] }).notificacoes);
    } catch {
      /* sem rede: mantém o que já tinha */
    }
  }, [api]);

  // A cada 1 min, só com a aba visível (07/12/2026): o sino fica em todas as telas e abas esquecidas consumiam a noite toda.
  useIntervaloVisivel(carregar, 60_000);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => raiz.current && !raiz.current.contains(e.target as Node) && setAberto(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  const naoLidas = (lista ?? []).filter((n) => !n.lidaEm).length;

  const marcar = async (corpo: { id: number } | { todas: true }) => {
    const agora = new Date().toISOString();
    setLista((l) => (l ?? []).map((n) => (!n.lidaEm && ('todas' in corpo || n.id === corpo.id) ? { ...n, lidaEm: agora } : n)));
    await fetch(api, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }).catch(() => undefined);
  };

  const abrir = (n: NotificacaoAgendamento) => {
    if (!n.lidaEm) marcar({ id: n.id });
    setAberto(false);
    if (n.link) router.push(n.link);
  };

  return (
    <div className={s.raiz} ref={raiz}>
      <button
        type="button"
        className={s.sino}
        aria-expanded={aberto}
        aria-label={naoLidas ? `${naoLidas} notificação(ões) não lida(s)` : 'Notificações'}
        title="Notificações"
        onClick={() => setAberto(!aberto)}
      >
        <Notification size={20} />
        {naoLidas > 0 && <span className={s.contador}>{naoLidas > 99 ? '99+' : naoLidas}</span>}
      </button>

      {aberto && (
        <div className={s.painel} role="dialog" aria-label="Notificações">
          <header className={s.cab}>
            <div>
              <strong>Notificações</strong>
              <span>Avisos do {sistema === 'fiscal' ? 'Fiscal' : 'Agendamento'} para você.</span>
            </div>
            <button type="button" className={s.fechar} onClick={() => setAberto(false)} aria-label="Fechar">
              <Close size={16} />
            </button>
          </header>

          <div className={s.corpo}>
            {lista === null && <p className={s.vazio}>Carregando...</p>}
            {lista?.length === 0 && <p className={s.vazio}>Nenhuma notificação.</p>}
            {lista?.map((n) => (
              <section key={n.id} className={s.grupo} data-nova={!n.lidaEm}>
                <h3>
                  {!n.lidaEm && <span className={s.selo}>NOVO</span>}
                  {n.link ? (
                    <Link
                      href={n.link}
                      className={s.linkDia}
                      onClick={(e) => {
                        e.preventDefault();
                        abrir(n);
                      }}
                    >
                      {n.titulo}
                    </Link>
                  ) : (
                    n.titulo
                  )}{' '}
                  <small>· {quando(n.criadoEm)}</small>
                </h3>
                <ul>
                  <li>
                    <CheckmarkOutline size={16} />
                    <span>{n.texto}</span>
                  </li>
                </ul>
              </section>
            ))}
          </div>

          <footer className={s.rodape}>
            <Link href={`/${sistema}/devolucoes`} onClick={() => setAberto(false)}>
              Ir para Devoluções
            </Link>
            <button type="button" onClick={() => marcar({ todas: true })} disabled={!naoLidas}>
              Marcar tudo como lido
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}
