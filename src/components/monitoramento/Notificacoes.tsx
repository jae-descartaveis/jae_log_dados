'use client';

import { Close, Notification, WarningAlt } from '@carbon/icons-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useIntervaloVisivel } from '@/components/comum/useIntervaloVisivel';
import type { Notificacao } from '@/app/api/monitoramento/notificacoes/route';
import { textoDivergencia, type DivergenciaDia } from '@/lib/monitoramento/dados/conferencia-devolucoes';
import { fmtData } from '@/lib/monitoramento/dados/agregacoes';
import s from '@/components/comum/notificacoes.module.css';

const TIPO: Record<string, string> = {
  rejeitada: 'Linha rejeitada',
  data_corrigida: 'Data corrigida',
  fechamento: 'Fechamento não confere',
  percentual: '"%" divergente',
  motivo_fora_catalogo: 'Motivo fora do catálogo',
  duplicada: 'Registro repetido',
};

/**
 * Ícone de notificações (canto superior direito): inconsistências encontradas nas planilhas
 * importadas. O contador mostra os avisos de importações que o usuário ainda não viu.
 * "Visto" fica guardado neste navegador (preferência de cada pessoa).
 */
export function Notificacoes({ usuarioId }: { usuarioId: string }) {
  const [lista, setLista] = useState<Notificacao[] | null>(null);
  const [aberto, setAberto] = useState(false);
  const [vistoAte, setVistoAte] = useState(0);
  const [divs, setDivs] = useState<DivergenciaDia[]>([]);
  // Divergências já vistas (pela assinatura: se os números mudarem, volta a contar como nova).
  const [divsVistas, setDivsVistas] = useState<Set<string>>(new Set());
  const chaveDivs = `jae.notificacoes.divergencias.${usuarioId}`;
  const raiz = useRef<HTMLDivElement>(null);
  const chaveVisto = `jae.notificacoes.vistoAte.${usuarioId}`;

  const carregar = useCallback(async () => {
    try {
      const r = await fetch('/api/monitoramento/notificacoes', { cache: 'no-store' });
      if (r.ok) {
        const j = (await r.json()) as { notificacoes: Notificacao[]; divergencias?: DivergenciaDia[] };
        setLista(j.notificacoes);
        setDivs(j.divergencias ?? []);
      }
    } catch {
      /* sem rede: mantém o que já tinha */
    }
  }, []);

  useEffect(() => {
    try {
      setVistoAte(Number(localStorage.getItem(chaveVisto)) || 0);
      setDivsVistas(new Set(JSON.parse(localStorage.getItem(chaveDivs) ?? '[]') as string[]));
    } catch {
      /* armazenamento indisponível: tudo aparece como novo */
    }
  }, [chaveVisto, chaveDivs]);
  // Revisa a cada 5 min, só com a aba visível (07/12/2026).
  useIntervaloVisivel(carregar, 5 * 60_000);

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

  const novas = (lista ?? []).filter((n) => n.importacaoId > vistoAte);
  const divsNovas = divs.filter((d) => !divsVistas.has(d.assinatura));
  const qtdNovas = novas.reduce((a, n) => a + n.avisos.length, 0) + divsNovas.length;

  const marcarVisto = () => {
    const ultimo = Math.max(0, ...(lista ?? []).map((n) => n.importacaoId));
    setVistoAte(ultimo);
    const assinaturas = divs.map((d) => d.assinatura);
    setDivsVistas(new Set(assinaturas));
    try {
      localStorage.setItem(chaveVisto, String(ultimo));
      localStorage.setItem(chaveDivs, JSON.stringify(assinaturas));
    } catch {
      /* ignora */
    }
  };

  return (
    <div className={s.raiz} ref={raiz}>
      <button
        type="button"
        className={s.sino}
        aria-expanded={aberto}
        aria-label={qtdNovas ? `${qtdNovas} inconsistência(s) nova(s) nas planilhas` : 'Inconsistências nas planilhas'}
        title="Inconsistências nas planilhas importadas"
        onClick={() => setAberto(!aberto)}
      >
        <Notification size={20} />
        {qtdNovas > 0 && <span className={s.contador}>{qtdNovas > 99 ? '99+' : qtdNovas}</span>}
      </button>

      {aberto && (
        <div className={s.painel} role="dialog" aria-label="Inconsistências nas planilhas">
          <header className={s.cab}>
            <div>
              <strong>Dados inconsistentes nas planilhas</strong>
              <span>Corrigidos ou descartados automaticamente na importação. Confira na planilha de origem.</span>
            </div>
            <button type="button" className={s.fechar} onClick={() => setAberto(false)} aria-label="Fechar">
              <Close size={16} />
            </button>
          </header>

          <div className={s.corpo}>
            {lista === null && <p className={s.vazio}>Carregando...</p>}
            {divs.length > 0 && (
              <section className={s.grupo} data-nova={divsNovas.length > 0} data-tipo="divergencia">
                <h3>
                  {divsNovas.length > 0 && <span className={s.selo}>NOVO</span>}
                  Planilha do dia × base de devoluções <small>· {divs.length} dia(s) sem bater · some quando corrigido</small>
                </h3>
                <ul>
                  {divs.map((d) => (
                    <li key={d.assinatura} data-nova={!divsVistas.has(d.assinatura) || undefined}>
                      <WarningAlt size={16} />
                      <span>
                        <Link href={`/dashboard?visao=dia&periodo=${d.data}`} onClick={() => setAberto(false)} className={s.linkDia}>
                          {fmtData(d.data)}
                        </Link>{' '}
                        <strong>{d.tipo === 'quantidade' ? 'Quantidade diferente' : 'Tratativa diferente'}</strong>: {textoDivergencia(d)}.
                        {d.rotas.length > 0 && (
                          <span className={s.detalheDiv}>
                            {d.rotas.slice(0, 6).map((r) => `${r.rota || '(sem rota)'} ${r.veiculo}: ${r.planilha.canc}+${r.planilha.reent} × ${r.base.canc}+${r.base.reent}`).join(' · ')}
                            {d.rotas.length > 6 ? ` · e mais ${d.rotas.length - 6}` : ''}
                            {d.semPlaca > 0 ? ` · ${d.semPlaca} NF(s) da base sem operação com a mesma placa` : ''}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {lista?.length === 0 && !divs.length && <p className={s.vazio}>Nenhuma inconsistência nas últimas importações.</p>}
            {lista?.map((n) => (
              <section key={n.importacaoId} className={s.grupo} data-nova={n.importacaoId > vistoAte}>
                <h3>
                  {n.importacaoId > vistoAte && <span className={s.selo}>NOVO</span>}
                  {n.arquivo} <small>· importação #{n.importacaoId} · {new Date(n.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small>
                </h3>
                <ul>
                  {n.avisos.map((a, i) => (
                    <li key={i}>
                      <WarningAlt size={16} />
                      <span>
                        <strong>{TIPO[a.tipo] ?? a.tipo}</strong> · {a.aba}
                        {a.linha ? `, linha ${a.linha}` : ''}: {a.mensagem}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <footer className={s.rodape}>
            <Link href="/importar" onClick={() => setAberto(false)}>
              Ir para importação
            </Link>
            <button type="button" onClick={marcarVisto} disabled={!qtdNovas}>
              Marcar tudo como visto
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}
