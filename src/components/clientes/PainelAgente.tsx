'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { analisarComAgente } from '@/app/(clientes)/clientes/acoes';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import { NOME_FATOR, NOME_FONTE, NOME_RECOMENDACAO, type Analise, type Recomendacao } from '@/lib/clientes/credito/tipos';
import { dataHora, moeda } from '@/lib/clientes/tipos';
import s from './clientes.module.css';

/**
 * Agente de crédito (0071): última análise da solicitação. Só cadastro e consulta veem (o RLS não entrega ao
 * vendedor). O cadastro pode rodar de novo, por exemplo depois de novos documentos.
 */

const TOM: Record<Recomendacao, 'verde' | 'amarelo' | 'vermelho'> = { aprovar: 'verde', analista: 'amarelo', recusar: 'vermelho' };
const pct = (v: number | null) => (v === null ? '-' : `${Math.round(v * 100)}%`);
const valorFator = (v: unknown) => (v === null || v === undefined || v === '' ? '-' : typeof v === 'number' ? v.toLocaleString('pt-BR') : String(v));

export function PainelAgente({ solicitacaoId, analise, podeRodar }: { solicitacaoId: string; analise: Analise | null; podeRodar: boolean }) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [rodando, setRodando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [aberto, setAberto] = useState(false);

  async function rodar() {
    setRodando(true);
    setMsg(null);
    try {
      const r = await chamarAcao(() => analisarComAgente(solicitacaoId));
      setMsg(r.ok ? { ok: true, texto: r.mensagem ?? 'Análise concluída.' } : { ok: false, texto: r.erro });
      iniciar(() => router.refresh());
    } catch (e) {
      setMsg({ ok: false, texto: e instanceof Error ? e.message : 'Erro inesperado.' });
    } finally {
      setRodando(false);
    }
  }

  const a = analise;
  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>
        <span>Análise do agente de crédito</span>
        {a && <span className={s.fraco}>{a.origem === 'manual' ? 'pedida' : 'automática'} · {dataHora(a.concluidaEm ?? a.criadaEm)}</span>}
      </h2>

      {!a && <p className={s.sub}>Esta solicitação ainda não foi analisada pelo agente.</p>}
      {a?.situacao === 'rodando' && <div className={s.aviso}>Análise em andamento: consultando os portais e o histórico. Atualize a página em instantes.</div>}
      {a?.situacao === 'erro' && <div className={s.erro}>A análise falhou: {a.erro}</div>}

      {a?.situacao === 'concluida' && a.recomendacao && (
        <>
          <div className={s.faixa} data-tom={a.aprovadaAutomaticamente ? 'verde' : TOM[a.recomendacao]} style={{ marginTop: 0 }}>
            <b>
              {a.aprovadaAutomaticamente ? 'Aprovada automaticamente pelo agente' : `Recomendação: ${NOME_RECOMENDACAO[a.recomendacao]}`}
              {' · '}limite sugerido {moeda(a.limiteSugerido)}
              {a.condicaoSugerida ? ` · ${a.condicaoSugerida}` : ''} · confiança {pct(a.confianca)}
            </b>
            {a.aprovadaAutomaticamente ? 'Dentro da alçada e sem nenhuma regra pedindo análise.' : `Não aprovou sozinho: ${a.encaminhamento || '-'}`}
          </div>

          <div className={s.faixa}>
            <b>Parecer{a.modelo === 'regras' ? ' (só regras, sem IA)' : ''}</b>
            {a.parecer}
          </div>

          <h3 className={s.blocoTitulo} style={{ marginTop: 16 }}>Consultas</h3>
          <table className={s.tabela}>
            <tbody>
              {a.consultas.map((c) => (
                <tr key={c.fonte}>
                  <td style={{ width: '30%', verticalAlign: 'top' }}>
                    <b>{NOME_FONTE[c.fonte]}</b>
                    <div className={c.ok ? s.fraco : s.alerta}>{c.ok ? (c.naoSeAplica ? 'Não se aplica' : 'Respondeu') : c.configurada ? 'FALHOU' : 'NÃO CONFIGURADA'}</div>
                  </td>
                  <td>{c.ok ? c.resumo.map((r, i) => <div key={i}>{r}</div>) : <span className={s.fraco}>{c.erro}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3 className={s.blocoTitulo} style={{ marginTop: 16 }}>Regras</h3>
          <table className={s.tabela}>
            <tbody>
              {a.regras
                .filter((r) => aberto || r.resultado === 'acionada')
                .map((r) => (
                  <tr key={r.id}>
                    {r.resultado === 'acionada' && r.efeito === 'pontos' ? (
                      // Regra de pontos só informa o parecer: a favor (verde) ou contra (amarelo).
                      <td style={{ width: 110, color: (r.parametro ?? 0) >= 0 ? 'var(--verde)' : 'var(--amarelo)', fontWeight: 600 }}>
                        {(r.parametro ?? 0) >= 0 ? 'A FAVOR' : 'CONTRA'}
                      </td>
                    ) : (
                      <td style={{ width: 110 }} className={r.resultado === 'acionada' ? s.alerta : s.fraco}>
                        {r.resultado === 'acionada' ? 'ACIONADA' : r.resultado === 'sem_dado' ? 'SEM DADO' : 'OK'}
                      </td>
                    )}
                    <td>{r.nome}</td>
                    <td className={s.fraco}>
                      {NOME_FATOR.get(r.fator) ?? r.fator}: {valorFator(r.valor)}
                    </td>
                  </tr>
                ))}
              {!aberto && !a.regras.some((r) => r.resultado === 'acionada') && (
                <tr>
                  <td colSpan={3} className={s.fraco}>Nenhuma regra acionada.</td>
                </tr>
              )}
            </tbody>
          </table>
          <button type="button" className={s.mini} onClick={() => setAberto(!aberto)} style={{ marginTop: 6 }}>
            {aberto ? 'Mostrar só as acionadas' : `Ver todas as ${a.regras.length} regras`}
          </button>

          <h3 className={s.blocoTitulo} style={{ marginTop: 16 }}>Decisões parecidas do setor</h3>
          {a.casos.length ? (
            <table className={s.tabela}>
              <thead>
                <tr>
                  <th>Solicitação</th>
                  <th>Semelhança</th>
                  <th>Pedido</th>
                  <th>Decisão</th>
                </tr>
              </thead>
              <tbody>
                {a.casos.map((c) => (
                  <tr key={c.numero} title={c.parecer || c.motivo}>
                    <td className="mono">CAD-{String(c.numero).padStart(4, '0')}</td>
                    <td className="mono">{pct(c.semelhanca)}</td>
                    <td className={s.num}>{moeda(c.limiteSolicitado)}</td>
                    <td>{c.decisao === 'aprovada' ? `Aprovado ${moeda(c.limiteAprovado)}` : `Recusado: ${c.motivo}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className={s.sub}>Ainda não há decisões do setor no sistema para comparar. Cada solicitação decidida passa a servir de referência.</p>
          )}
        </>
      )}

      {msg && <div className={msg.ok ? s.ok : s.erro} style={{ marginTop: 10 }}>{msg.texto}</div>}
      {podeRodar && (
        <div className={s.acoes} style={{ marginTop: 12 }}>
          <button type="button" className={s.botao} onClick={rodar} disabled={rodando || a?.situacao === 'rodando'}>
            {rodando ? 'Analisando (até 1 minuto)...' : a ? 'Analisar de novo' : 'Analisar com o agente'}
          </button>
        </div>
      )}
    </section>
  );
}
