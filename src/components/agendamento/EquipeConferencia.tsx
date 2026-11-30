'use client';

import { useEffect, useState } from 'react';
import { equipeExtra, salvarEquipe } from '@/app/(agendamento)/agendamento/acoes';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import type { Agendamento, LinhaEquipe, StatusEquipe } from '@/lib/agendamento/tipos';
import s from './agendamento.module.css';

const NOME: Record<StatusEquipe, string> = { livre: 'Livre', conferindo: 'Conferindo', ocupado: 'Ocupado', faltou: 'Faltou' };
const TOM: Record<StatusEquipe, string> = { livre: 'verde', conferindo: 'amarelo', ocupado: 'neutro', faltou: 'vermelho' };
const ORDEM: Record<StatusEquipe, number> = { livre: 0, conferindo: 1, ocupado: 2, faltou: 3 };
/** Hora atual em São Paulo, 'HH:MM'. */
const agoraSP = () => new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false });
/**
 * No horário de almoço cadastrado (Parâmetros) e não ausente: aparece como Ocupado · Almoçando. Com contagem em
 * aberto (conferindo) também fica Ocupado, sinalizando o almoço com a contagem em aberto (27/11/2026).
 */
const almocando = (e: LinhaEquipe, agora: string) =>
  !!e.almocoInicio && !!e.almocoFim && agora >= e.almocoInicio && agora < e.almocoFim && e.status !== 'faltou';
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
  const [agora, setAgora] = useState(agoraSP);
  // Atualiza a cada 30 s para o almoço entrar e sair na hora certa.
  useEffect(() => {
    const t = setInterval(() => setAgora(agoraSP()), 30000);
    return () => clearInterval(t);
  }, []);

  const extra = async (conferente: string, adicionar: boolean) => {
    setGravando(conferente);
    const r = await chamarAcao(() => equipeExtra(conferente, adicionar));
    if ('erro' in r) alert(r.erro);
    await onMudou();
    setGravando(null);
  };

  const mudar = async (conferente: string, status: StatusEquipe, agendamentoId: number | null = null) => {
    setGravando(conferente);
    const r = await chamarAcao(() => salvarEquipe(conferente, status, agendamentoId));
    if ('erro' in r) alert(r.erro);
    await onMudou();
    setGravando(null);
    setAlocando(null);
  };

  if (!equipe) return <p className={s.rodapeTabela}>Carregando a equipe...</p>;
  // Equipe do dia: padrão + extras adicionados. A situação mostrada já considera o almoço.
  const doDia = equipe.filter((e) => e.naEquipe).map((e) => ({ ...e, almoco: almocando(e, agora), mostra: (almocando(e, agora) ? 'ocupado' : e.status) as StatusEquipe }));
  const extrasFora = equipe.filter((e) => !e.naEquipe);
  const conta = (st: StatusEquipe) => doDia.filter((e) => e.mostra === st).length;
  const lista = [...doDia].sort((a, b) => ORDEM[a.mostra] - ORDEM[b.mostra] || a.conferente.localeCompare(b.conferente, 'pt-BR'));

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
      {doDia.length === 0 ? (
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
                <tr key={e.conferente} data-equipe={e.mostra}>
                  <td>
                    <strong>{e.conferente}</strong>
                    {!e.padrao && <span className={s.qtdNotas}>extra</span>}
                  </td>
                  <td>
                    <span className={s.situacao} data-tom={TOM[e.mostra]}>
                      {NOME[e.mostra]}
                    </span>
                  </td>
                  <td title={e.status === 'conferindo' ? `${e.almoco ? 'Almoçando com contagem em aberto · ' : ''}${e.fornecedor}${e.nf ? ` · NF ${e.nf}` : ''}` : undefined}>
                    {e.status === 'conferindo' ? (
                      <>
                        {e.almoco && <span className={s.alertaAlmoco}>Almoçando com contagem em aberto (até {e.almocoFim}) · </span>}
                        {e.fornecedor || '—'}
                        {e.nf && <span className={s.qtdNotas}>NF {e.nf}</span>}
                        {e.origem === 'wms' && <span className={s.wms}>WMS</span>}
                      </>
                    ) : e.almoco ? (
                      `Almoçando (até ${e.almocoFim})`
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
                          {!e.padrao && e.status !== 'conferindo' && (
                            <button className={s.acaoLinha} disabled={gravando === e.conferente} onClick={() => extra(e.conferente, false)} title="Tirar da equipe de hoje">
                              Tirar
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
      {podeEditar && extrasFora.length > 0 && <AdicionarExtra extras={extrasFora.map((e) => e.conferente)} gravando={gravando !== null} onAdicionar={(n) => extra(n, true)} />}
      <p className={s.rodapeTabela} style={{ marginTop: 0 }}>
        Quem lança produto numa conferência iniciada no WMS passa a Conferindo sozinho e volta a Livre quando a conferência termina. Ocupado e Faltou só mudam à mão.
      </p>
    </section>
  );
}

/** Botão discreto para pôr um conferente extra na equipe de hoje (os extras ficam fora até serem adicionados). */
function AdicionarExtra({ extras, gravando, onAdicionar }: { extras: string[]; gravando: boolean; onAdicionar: (nome: string) => void }) {
  const [aberto, setAberto] = useState(false);
  if (!aberto)
    return (
      <button className={s.linkDiscreto} onClick={() => setAberto(true)}>
        + Adicionar conferente extra hoje
      </button>
    );
  return (
    <span className={s.acoesLinha} style={{ justifyContent: 'flex-start' }}>
      <select
        className={s.selectAlocar}
        defaultValue=""
        autoFocus
        disabled={gravando}
        onChange={(ev) => {
          if (!ev.target.value) return;
          onAdicionar(ev.target.value);
          setAberto(false);
        }}
        aria-label="Conferente extra"
      >
        <option value="">Escolha o conferente extra</option>
        {extras.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      <button className={s.acaoLinha} onClick={() => setAberto(false)}>
        Voltar
      </button>
    </span>
  );
}
