'use client';

import { Renew } from '@carbon/icons-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { diaSemana, etapaCarga, fmtData, fmtMin, fmtNum, inicioEtapa, minutosEntre, NOME_ETAPA, totaisNotas, type Etapa } from '@/lib/agendamento/regras';
import type { Agendamento } from '@/lib/agendamento/tipos';
import { useDadosAgendamento } from './DadosAgendamento';
import { nfAbrivel } from './ItensNfe';
import { StatusWms, textoPausa, useAtualizacaoAtiva, useSincronizacaoWms } from './SincronizacaoWms';
import s from './agendamento.module.css';

/** Colunas do quadro, na ordem do dia da carga. */
// Não entregue (26/11/2026): só quando confirmado que a carga não vem mais; enquanto não há confirmação, fica em Aguardando chegada.
const COLUNAS: Etapa[] = ['aguardando', 'chegou', 'descarregando', 'contagem', 'aguardando_saida', 'finalizada', 'nao_entregue'];
const ATUALIZA_MS = 60_000;
const agoraHHMM = () => new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });

/**
 * AO VIVO (26/11/2026): a lista do dia resumida por etapa, pelo último horário lançado na baixa:
 * aguardando chegada, no pátio (chegou), descarregando, em contagem, aguardando saída (contagem encerrada, sem saída), entrega finalizada e não entregue.
 * Atualiza sozinho a cada minuto. Os horários são lançados na tela Recebimento.
 */
export function AoVivo() {
  const { hoje, lista, atualizarPeriodo } = useDadosAgendamento();
  const [agora, setAgora] = useState(agoraHHMM);
  const [atualizado, setAtualizado] = useState(agoraHHMM);
  // Só o dia de hoje vem do banco a cada atualização (02/12/2026).
  const atualizar = () => {
    atualizarPeriodo(hoje, hoje);
    setAtualizado(agoraHHMM());
  };
  // Início e fim da contagem chegam do WMS a cada minuto.
  const { res: wms } = useSincronizacaoWms(hoje);

  // Só com a aba visível e no horário (02/12/2026); ao voltar para a aba depois de pausada, atualiza na hora.
  const ativa = useAtualizacaoAtiva();
  const pausou = useRef(false);
  useEffect(() => {
    if (!ativa) {
      if (ativa === false) pausou.current = true;
      return;
    }
    if (pausou.current) {
      atualizar();
      pausou.current = false;
    }
    const t = setInterval(atualizar, ATUALIZA_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativa, hoje]);
  useEffect(() => {
    const r = setInterval(() => setAgora(agoraHHMM()), 15_000);
    return () => clearInterval(r);
  }, []);

  const doDia = lista.filter((a) => a.dataAgenda === hoje);
  const por = new Map<Etapa, Agendamento[]>();
  for (const a of doDia) {
    const e = etapaCarga(a);
    por.set(e, [...(por.get(e) ?? []), a]);
  }
  const ativos = doDia.filter((a) => a.estado !== 'cancelado').length;
  const cancelados = por.get('cancelado')?.length ?? 0;

  return (
    <main className={s.pagina}>
      <div className={s.cabecalho}>
        <div>
          <h1 className={s.titulo}>Ao vivo</h1>
          <p className={s.sub}>
            Cargas de hoje, {fmtData(hoje)} ({diaSemana(hoje)}), pela etapa em que estão. Atualizado às {atualizado}; atualiza sozinho a cada minuto.{textoPausa(ativa)}
          </p>
        </div>
        <div className={s.acoes}>
          <button
            className={p.botao}
            onClick={atualizar}
          >
            <Renew size={16} /> Atualizar
          </button>
        </div>
      </div>

      <section className={`${s.kpis} ${s.kpisVivo}`} style={{ '--n': COLUNAS.length } as React.CSSProperties} aria-label="Cargas por etapa">
        {COLUNAS.map((e) => (
          <div key={e} className={s.kpi} data-tom={e === 'finalizada' ? 'verde' : e === 'nao_entregue' ? 'vermelho' : e === 'aguardando' ? undefined : 'amarelo'}>
            <span className="rotulo">{NOME_ETAPA[e]}</span>
            <div className={s.kpiValor}>{por.get(e)?.length ?? 0}</div>
            <div className={s.kpiCtx}>{ativos ? `${Math.round(((por.get(e)?.length ?? 0) / ativos) * 100)}% das ${ativos} cargas` : 'sem cargas hoje'}</div>
          </div>
        ))}
      </section>
      <p className={s.rodapeTabela} style={{ margin: 0 }}>
        <StatusWms res={wms} />
      </p>
      {cancelados > 0 && (
        <p className={s.rodapeTabela} style={{ margin: 0 }}>
          Fora do quadro: {cancelados} cancelado(s) hoje.
        </p>
      )}

      <section className={s.quadro} aria-label="Quadro do dia">
        {COLUNAS.map((e) => {
          const cargas = (por.get(e) ?? []).sort((x, y) => (inicioEtapa(x) ?? '').localeCompare(inicioEtapa(y) ?? '') || x.id - y.id);
          return (
            <div key={e} className={s.quadroColuna} data-etapa={e}>
              <h2 className={s.quadroTitulo}>
                {NOME_ETAPA[e]} <span>{cargas.length}</span>
              </h2>
              {cargas.map((a) => {
                const desde = inicioEtapa(a);
                const ha = desde && e !== 'finalizada' && e !== 'nao_entregue' ? minutosEntre(desde, agora) : null;
                const comNf = a.notas.some((n) => nfAbrivel(n.nfNumero, a.dataAgenda));
                return (
                  <div key={a.id} className={s.cartaoCaixa}>
                  <Link href={`/agendamento/recebimento?agendamento=${a.id}`} className={s.cartao}>
                    <span className={s.cartaoCab}>
                      <span className="mono">{a.senha}</span>
                      <span>{a.local || 'sem portão'}</span>
                    </span>
                    <strong title={a.fornecedor}>{a.fornecedor}</strong>
                    <span className={s.cartaoInfo}>
                      {a.notas.length} nota(s) · {fmtNum(totaisNotas(a.notas).volumes)} vol.
                      {a.previsaoMin ? ` · previsão ${fmtMin(a.previsaoMin)}` : ''}
                    </span>
                    {desde && e !== 'nao_entregue' && (
                      <span className={s.cartaoHora}>
                        {e === 'finalizada' ? `finalizada às ${desde}` : `${e === 'aguardando_saida' ? 'contagem encerrada às' : 'desde'} ${desde}${ha !== null ? ` · há ${fmtMin(ha)}` : ''}`}
                      </span>
                    )}
                  </Link>
                  {/* Abre a Agenda no dia da entrega, com o agendamento marcado e os itens de todas as NFs abertos (04/12/2026). */}
                  {comNf && (
                    <Link href={`/agendamento?agendamento=${a.id}&nfs=1`} className={s.cartaoNfs} title="Ver os itens das NFs desta entrega na Agenda">
                      Ver NFs
                    </Link>
                  )}
                  </div>
                );
              })}
              {cargas.length === 0 && <span className={s.quadroVazio}>Nenhuma</span>}
            </div>
          );
        })}
      </section>
    </main>
  );
}
