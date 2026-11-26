'use client';

import { useState } from 'react';
import { salvarEquipe } from '@/app/(agendamento)/agendamento/acoes';
import type { Agendamento, LinhaEquipe, StatusEquipe } from '@/lib/agendamento/tipos';
import s from './agendamento.module.css';

const NOME: Record<StatusEquipe, string> = { livre: 'Livre', conferindo: 'Conferindo', ocupado: 'Ocupado', faltou: 'Faltou' };
const TOM: Record<StatusEquipe, string> = { livre: 'verde', conferindo: 'amarelo', ocupado: 'neutro', faltou: 'vermelho' };
const ORDEM: Record<StatusEquipe, number> = { livre: 0, conferindo: 1, ocupado: 2, faltou: 3 };
const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }) : '');

/**
 * EQUIPE de conferência de hoje (abaixo da listagem do Recebimento, 26/11/2026): quem está livre para ser
 * alocado num recebimento que acabou de chegar. Alocação à mão ou pelo WMS (quem está com uma conferência
 * iniciada passa a "conferindo" sozinho). Ocupado (outra demanda) e Faltou só mudam à mão.
 */
export function EquipeConferencia({
  equipe,
  recebimentos,
  podeEditar,
  onMudou,
}: {
  equipe: LinhaEquipe[] | null;
  /** Agendamentos de hoje em que dá para alocar alguém. */
  recebimentos: Agendamento[];
  podeEditar: boolean;
  onMudou: () => Promise<void>;
}) {
  const [alocando, setAlocando] = useState<string | null>(null);
  const [gravando, setGravando] = useState<string | null>(null);

  const mudar = async (conferente: string, status: StatusEquipe, agendamentoId: number | null = null) => {
    setGravando(conferente);
    const r = await salvarEquipe(conferente, status, agendamentoId);
    if ('erro' in r) alert(r.erro);
    await onMudou();
    setGravando(null);
    setAlocando(null);
  };

  if (!equipe) return <p className={s.rodapeTabela}>Carregando a equipe...</p>;
  const conta = (st: StatusEquipe) => equipe.filter((e) => e.status === st).length;
  const lista = [...equipe].sort((a, b) => ORDEM[a.status] - ORDEM[b.status] || a.conferente.localeCompare(b.conferente, 'pt-BR'));

  return (
    <section className={s.bloco} aria-label="Equipe de conferência de hoje">
      <h2 className="rotulo">Equipe de conferência · hoje</h2>
      <div className={s.resumoEquipe}>
        {(['livre', 'conferindo', 'ocupado', 'faltou'] as StatusEquipe[]).map((st) => (
          <span key={st}>
            <span className={s.situacao} data-tom={TOM[st]}>
              {NOME[st]}
            </span>{' '}
            <strong>{conta(st)}</strong>
          </span>
        ))}
      </div>
      {equipe.length === 0 ? (
        <p className={s.rodapeTabela}>Nenhum conferente cadastrado. Inclua em Parâmetros → Conferentes.</p>
      ) : (
        <div className={s.tabelaCaixa} style={{ minHeight: 0, maxHeight: 'none' }}>
          <table className={`${s.tabela} ${s.tabelaEquipe}`}>
            <colgroup>
              <col style={{ width: 170 }} />
              <col style={{ width: 120 }} />
              <col />
              <col style={{ width: 110 }} />
              <col style={{ width: 360 }} />
            </colgroup>
            <thead>
              <tr>
                {['Conferente', 'Situação', 'Onde', 'Desde', ''].map((c, i) => (
                  <th key={i}>
                    <button tabIndex={-1}>{c}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lista.map((e) => (
                <tr key={e.conferente} data-equipe={e.status}>
                  <td>
                    <strong>{e.conferente}</strong>
                  </td>
                  <td>
                    <span className={s.situacao} data-tom={TOM[e.status]}>
                      {NOME[e.status]}
                    </span>
                  </td>
                  <td title={e.status === 'conferindo' ? `${e.fornecedor}${e.nf ? ` · NF ${e.nf}` : ''}` : undefined}>
                    {e.status === 'conferindo' ? (
                      <>
                        {e.fornecedor || '—'}
                        {e.nf && <span className={s.qtdNotas}>NF {e.nf}</span>}
                        {e.origem === 'wms' && <span className={s.wms}>WMS</span>}
                      </>
                    ) : e.status === 'ocupado' ? (
                      'Outra demanda'
                    ) : e.status === 'faltou' ? (
                      'Ausente hoje'
                    ) : (
                      'Disponível para alocar'
                    )}
                  </td>
                  <td className="mono">{hora(e.atualizadoEm) || '—'}</td>
                  <td className={s.celAcoes} style={{ textAlign: 'right' }}>
                    {podeEditar &&
                      (alocando === e.conferente ? (
                        <span className={s.acoesLinha}>
                          <select
                            className={s.selectAlocar}
                            defaultValue=""
                            autoFocus
                            disabled={gravando === e.conferente}
                            onChange={(ev) => ev.target.value && mudar(e.conferente, 'conferindo', Number(ev.target.value))}
                            aria-label={`Recebimento para ${e.conferente}`}
                          >
                            <option value="">Escolha o recebimento</option>
                            {recebimentos.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.senha} · {a.fornecedor}
                              </option>
                            ))}
                          </select>
                          <button className={s.acaoLinha} onClick={() => setAlocando(null)}>
                            Voltar
                          </button>
                        </span>
                      ) : (
                        <span className={s.acoesLinha}>
                          {e.status !== 'conferindo' && (
                            <button className={s.acaoLinha} disabled={gravando === e.conferente || !recebimentos.length} onClick={() => setAlocando(e.conferente)} title={recebimentos.length ? 'Alocar num recebimento de hoje' : 'Nenhum recebimento de hoje para alocar'}>
                              Alocar
                            </button>
                          )}
                          {e.status !== 'ocupado' && (
                            <button className={s.acaoLinha} disabled={gravando === e.conferente} onClick={() => mudar(e.conferente, 'ocupado')} title="Em outra demanda: fica assim até mudar à mão (o WMS não mexe)">
                              Ocupado
                            </button>
                          )}
                          {e.status !== 'faltou' && (
                            <button className={s.acaoLinha} data-tom="vermelho" disabled={gravando === e.conferente} onClick={() => mudar(e.conferente, 'faltou')} title="Ausente hoje">
                              Faltou
                            </button>
                          )}
                          {e.status !== 'livre' && (
                            <button className={s.acaoLinha} data-tom="verde" disabled={gravando === e.conferente} onClick={() => mudar(e.conferente, 'livre')}>
                              Livre
                            </button>
                          )}
                        </span>
                      ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className={s.rodapeTabela} style={{ marginTop: 0 }}>
        Quem lança produto numa conferência iniciada no WMS passa a Conferindo sozinho e volta a Livre quando a conferência termina. Ocupado e Faltou só mudam à mão.
      </p>
    </section>
  );
}
