'use client';

import { Renew } from '@carbon/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Kpi, Kpis, Painel, Sinal } from '@/components/dashboard/ui';
import { Tabela, type Coluna } from '@/components/dashboard/Tabela';
import d from '@/components/dashboard/dashboard.module.css';
import { fmtData, fmtDiaSemana, fmtNum, fmtPct } from '@/lib/dados/agregacoes';
import type { Entrega } from '@/lib/dados/tipos';
import type { LeituraAoVivo } from '@/lib/google/planilha-diaria';
import { consolidar } from '@/lib/regras/indicadores';
import s from './ao-vivo.module.css';

/** Intervalo de atualização automática do painel. */
const INTERVALO_MS = 2 * 60_000;

const COLUNAS: Coluna<Entrega>[] = [
  { rotulo: 'Rota', valor: (e) => e.rota },
  { rotulo: 'ID', valor: (e) => e.idCarga, mono: true },
  { rotulo: 'Veículo', valor: (e) => e.veiculo, mono: true },
  { rotulo: 'Motorista', valor: (e) => e.motorista },
  { rotulo: 'Pedidos', valor: (e) => e.pedidos, num: true },
  { rotulo: 'Realizadas', valor: (e) => e.realizadas, num: true },
  { rotulo: 'Cancel.', valor: (e) => e.cancelamento, num: true },
  { rotulo: 'Reentr.', valor: (e) => e.reentrega, num: true },
  { rotulo: 'Pendentes', valor: (e) => e.pendentes, num: true },
  { rotulo: 'Eficiência', valor: (e) => e.eficiencia, render: (e) => fmtPct(e.eficiencia), num: true },
  { rotulo: 'Sinal', valor: (e) => e.semaforo, render: (e) => <Sinal semaforo={e.semaforo} /> },
];

const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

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

  // Busca ao abrir/trocar o dia e a cada 2 min, só com a aba do navegador visível.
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
  const andamento = tot.pedidos ? (tot.pedidos - tot.pendentes) / tot.pedidos : null;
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
              {leitura.origem === 'arquivo_teste' ? 'Arquivo local de teste' : 'Planilha Google'} · aba {leitura.aba} · lido às {hora(leitura.lidoEm)} · atualiza a cada 2 min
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
              <Kpi rotulo="Operações" valor={fmtNum(entregas.length)} contexto={`${new Set(entregas.map((e) => e.rota)).size} rota(s)`} />
              <Kpi rotulo="Pedidos" valor={fmtNum(tot.pedidos)} />
              <Kpi
                rotulo="Andamento"
                valor={fmtPct(andamento)}
                contexto={`${fmtNum(tot.pendentes)} pendente(s)`}
                partes={[
                  { rotulo: 'Realizadas', valor: tot.realizadas, cor: 'var(--teal-700)' },
                  { rotulo: 'Retornos', valor: tot.retornos, cor: 'var(--amarelo)' },
                  { rotulo: 'Pendentes', valor: tot.pendentes, cor: 'var(--borda-forte)' },
                ]}
              />
              <Kpi rotulo="Realizadas" valor={fmtNum(tot.realizadas)} de={fmtNum(tot.pedidos)} />
              <Kpi rotulo="Retornos" valor={fmtNum(tot.retornos)} contexto={`${fmtNum(tot.reentrega)} reentr. · ${fmtNum(tot.cancelamento)} cancel.`} />
              <Kpi rotulo="Eficiência" valor={fmtPct(tot.eficiencia)} semaforo={tot.semaforo} eficiencia contexto={tot.pendentes ? 'parcial: pendentes ainda contam como não realizadas' : undefined} />
            </Kpis>

            <Painel titulo="Operações do dia" sub={`${entregas.length} operação(ões) · menor eficiência primeiro`}>
              <Tabela linhas={entregas} colunas={COLUNAS} ordemInicial={{ coluna: 9, desc: false }} buscavel placeholderBusca="Buscar rota, placa, motorista..." />
            </Painel>

            {inconsistencias.length > 0 && (
              <Painel titulo="Pontos de atenção na planilha" sub={`${inconsistencias.length} aviso(s) da leitura`}>
                <ul className={s.avisos}>
                  {inconsistencias.slice(0, 30).map((a, i) => (
                    <li key={i}>
                      Linha {a.linha}: {a.mensagem}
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
