'use client';

import { Renew, WarningAlt } from '@carbon/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Kpi, Kpis, Painel } from '@/components/dashboard/ui';
import d from '@/components/dashboard/dashboard.module.css';
import { fmtData, fmtDiaSemana, fmtNum, fmtPct } from '@/lib/dados/agregacoes';
import type { Entrega } from '@/lib/dados/tipos';
import type { LeituraAoVivo } from '@/lib/google/planilha-diaria';
import { consolidar } from '@/lib/regras/indicadores';
import { chave, rotuloPessoa } from '@/lib/regras/normalizacao';
import s from './ao-vivo.module.css';

/** Intervalo de atualização automática do painel. */
const INTERVALO_MS = 5 * 60_000;

const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const emAtencao = (e: Entrega) => chave(e.status).startsWith('ATEN');
const finalizada = (e: Entrega) => chave(e.status) === 'FINALIZADO';
/** Número como na planilha: zero aparece vazio nas colunas de quantidade. */
const qtd = (n: number) => (n ? fmtNum(n) : '');

function Status({ e }: { e: Entrega }) {
  const st = e.status || '';
  const tipo = emAtencao(e) ? 'atencao' : finalizada(e) ? 'finalizado' : st ? 'outro' : 'vazio';
  return (
    <span className={s.status} data-tipo={tipo}>
      {st || 'em rota'}
    </span>
  );
}

export function AoVivo({ hoje }: { hoje: string }) {
  const [data, setData] = useState(hoje);
  const [leitura, setLeitura] = useState<LeituraAoVivo | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [falhaRede, setFalhaRede] = useState(false);

  const buscar = useCallback(
    async (forcar = false) => {
      setCarregando(true);
      try {
        const r = await fetch(`/api/ao-vivo?data=${data}${forcar ? '&forcar=1' : ''}`, { cache: 'no-store' });
        if (!r.ok) throw new Error(String(r.status));
        setLeitura(await r.json());
        setFalhaRede(false);
      } catch {
        setFalhaRede(true);
      } finally {
        setCarregando(false);
      }
    },
    [data],
  );

  // Busca ao abrir/trocar o dia e a cada 5 min, só com a aba do navegador visível.
  useEffect(() => {
    buscar();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') buscar();
    }, INTERVALO_MS);
    const aoVoltar = () => document.visibilityState === 'visible' && buscar();
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [buscar]);

  const entregas = useMemo(() => leitura?.entregas ?? [], [leitura]);
  const tot = useMemo(() => consolidar(entregas), [entregas]);
  const atencao = useMemo(() => entregas.filter(emAtencao), [entregas]);
  const nFinalizadas = entregas.filter(finalizada).length;
  const diaFechado = tot.pendentes === 0 && entregas.length > 0;
  const dias = useMemo(() => [...new Set([hoje, ...(leitura?.diasDisponiveis ?? [])])].sort().reverse().slice(0, 15), [hoje, leitura]);
  const inconsistencias = (leitura?.avisos ?? []).filter((a) => a.tipo !== 'informativo');

  return (
    <>
      <div className={d.filtros}>
        <div className={d.campo}>
          <span className="rotulo">Dia</span>
          <select value={data} onChange={(e) => setData(e.target.value)}>
            {dias.map((x) => (
              <option key={x} value={x}>
                {fmtDiaSemana(x)}/{x.slice(0, 4)}
                {x === hoje ? ' (hoje)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className={s.estado}>
          <span className={s.marca} data-ativo={leitura?.estado === 'ok' && data === hoje} />
          {leitura ? (
            <>
              {leitura.origem === 'arquivo_teste' ? 'Arquivo local de teste' : 'Planilha Google'} · aba {leitura.aba} · lido às {hora(leitura.lidoEm)} · atualiza a cada 5 min
            </>
          ) : (
            'Lendo a planilha...'
          )}
          {falhaRede && <strong className={s.falha}> · sem conexão com o servidor; tentando de novo</strong>}
        </div>
        <div className={d.acoes}>
          <button type="button" className={d.botao} onClick={() => buscar(true)} disabled={carregando}>
            <Renew size={16} /> {carregando ? 'Atualizando...' : 'Atualizar agora'}
          </button>
        </div>
      </div>

      <main className={d.conteudo} aria-busy={carregando}>
        <div className={s.aviso}>
          <strong>Provisório.</strong> Dados lidos agora da planilha do monitoramento, sem gravar no banco. O oficial continua sendo o
          dashboard Excel importado na manhã seguinte.
        </div>

        {leitura && leitura.estado !== 'ok' && (
          <div className={d.painel}>
            <h2 className="rotulo" style={{ marginBottom: 8 }}>
              {leitura.estado === 'sem_aba' && `Sem dados de ${fmtData(data)}`}
              {leitura.estado === 'sem_acesso' && 'Acesso à planilha ainda não liberado'}
              {leitura.estado === 'nao_configurado' && 'Planilha não configurada'}
              {leitura.estado === 'erro' && 'Não foi possível ler a planilha'}
            </h2>
            <p>{leitura.mensagem}</p>
            {leitura.estado === 'sem_acesso' && (
              <p className={s.dica}>Quando o compartilhamento for aprovado, o painel passa a funcionar sozinho. Para conferir: <code>npm run checar-google</code>.</p>
            )}
            {leitura.estado === 'sem_aba' && leitura.diasDisponiveis[0] && (
              <p className={s.dica}>
                Último dia com aba: {fmtData(leitura.diasDisponiveis[0])}.{' '}
                <button type="button" className={d.botao} onClick={() => setData(leitura.diasDisponiveis[0])}>
                  Ver {fmtData(leitura.diasDisponiveis[0])}
                </button>
              </p>
            )}
          </div>
        )}

        {leitura?.estado === 'ok' && (
          <>
            <Kpis>
              {/* Semáforo só com o dia fechado: no meio do dia os pendentes derrubam a % naturalmente. */}
              <Kpi
                rotulo="% do dia"
                valor={fmtPct(tot.eficiencia, 2)}
                semaforo={diaFechado ? tot.semaforo : null}
                eficiencia
                contexto={`${fmtNum(tot.realizadas)} realizadas de ${fmtNum(tot.pedidos)} pedidos${diaFechado ? '' : ' · parcial'}`}
              />
              <Kpi
                rotulo="Andamento"
                valor={fmtNum(tot.pendentes)}
                contexto="pedidos pendentes"
                partes={[
                  { rotulo: 'Realizadas', valor: tot.realizadas, cor: 'var(--teal-700)' },
                  { rotulo: 'Retornos', valor: tot.retornos, cor: 'var(--amarelo)' },
                  { rotulo: 'Pendentes', valor: tot.pendentes, cor: 'var(--borda-forte)' },
                ]}
              />
              <Kpi rotulo="Retornos" valor={fmtNum(tot.retornos)} contexto={`${fmtNum(tot.reentrega)} reentr. · ${fmtNum(tot.cancelamento)} cancel.`} />
              <Kpi rotulo="Rotas finalizadas" valor={fmtNum(nFinalizadas)} de={fmtNum(entregas.length)} />
              <Kpi rotulo="Em atenção" valor={fmtNum(atencao.length)} semaforo={atencao.length ? 'AMARELO' : null} contexto={atencao.length ? 'marcadas na planilha' : 'nenhuma rota marcada'} />
            </Kpis>

            {atencao.length > 0 && (
              <section className={s.atencao}>
                <h2>
                  <WarningAlt size={16} /> {atencao.length} rota(s) com marcação de atenção
                </h2>
                <div className={s.atencaoLista}>
                  {atencao.map((e) => (
                    <div key={`${e.idCarga}-${e.veiculo}`} className={s.atencaoItem}>
                      <strong>{e.rota || '(sem rota)'}</strong>
                      <span>
                        {e.veiculo} · {rotuloPessoa(e.motorista, e.transportadoras.motorista) || 'sem motorista'}
                      </span>
                      <span className={s.atencaoNum}>
                        {fmtNum(e.realizadas)} de {fmtNum(e.pedidos)} realizadas · {fmtNum(e.pendentes)} pendente(s) · {fmtPct(e.eficiencia, 2)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <Painel titulo="Planilha do dia" sub={`Aba ${leitura.aba} · mesma ordem e colunas da planilha do monitoramento`}>
              <PlanilhaDoDia entregas={entregas} tot={tot} />
            </Painel>

            {inconsistencias.length > 0 && (
              <Painel titulo="Pontos de atenção na leitura" sub={`${inconsistencias.length} aviso(s)`}>
                <ul className={s.avisos}>
                  {inconsistencias.slice(0, 30).map((a, i) => (
                    <li key={i}>
                      {a.linha ? `Linha ${a.linha}: ` : ""}{a.mensagem}
                    </li>
                  ))}
                </ul>
              </Painel>
            )}
          </>
        )}
      </main>
    </>
  );
}

/** Repetição da aba do dia: mesmas colunas e ordem; linhas em atenção destacadas; quadro de totais ao final. */
function PlanilhaDoDia({ entregas, tot }: { entregas: Entrega[]; tot: ReturnType<typeof consolidar> }) {
  return (
    <>
      <div className={s.rolagem}>
        <table className={s.planilha}>
          <thead>
            <tr>
              <th>Veículo</th>
              <th>Motorista</th>
              <th>Ajudante</th>
              <th>Ajudante 2</th>
              <th>Rota</th>
              <th>ID</th>
              <th data-num>Pedidos</th>
              <th data-num>Realizadas</th>
              <th data-num>Cancelamento</th>
              <th data-num>Reentrega</th>
              <th data-num>%</th>
              <th data-num>Pendentes</th>
              <th>Recebido</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {entregas.map((e, i) => (
              <tr key={i} data-atencao={emAtencao(e)}>
                <td className="mono">{e.veiculo}</td>
                <td>{rotuloPessoa(e.motorista, e.transportadoras.motorista)}</td>
                <td>{rotuloPessoa(e.ajudante, e.transportadoras.ajudante)}</td>
                <td>{rotuloPessoa(e.ajudante2, e.transportadoras.ajudante2)}</td>
                <td>{e.rota}</td>
                <td className="mono">{e.idCarga}</td>
                <td data-num>{qtd(e.pedidos)}</td>
                <td data-num>{qtd(e.realizadas)}</td>
                <td data-num>{qtd(e.cancelamento)}</td>
                <td data-num>{qtd(e.reentrega)}</td>
                <td data-num>{fmtPct(e.eficiencia, 2)}</td>
                <td data-num>{qtd(e.pendentes)}</td>
                <td>{e.recebidoPor}</td>
                <td>
                  <Status e={e} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={s.totais}>
        <dl>
          <dt>Total</dt>
          <dd>{fmtNum(tot.pedidos)}</dd>
          <dt>Realizadas</dt>
          <dd>{fmtNum(tot.realizadas)}</dd>
          <dt>Retornos</dt>
          <dd>{fmtNum(tot.retornos)}</dd>
          <dt>Pendentes</dt>
          <dd>{fmtNum(tot.pendentes)}</dd>
        </dl>
        <div className={s.totalPct}>{fmtPct(tot.eficiencia, 2)}</div>
      </div>
    </>
  );
}
