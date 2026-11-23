'use client';

import { DocumentExport, Renew, Repeat, Undo, WarningAlt } from '@carbon/icons-react';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RomaneiosDoDia } from '@/app/api/ao-vivo/romaneios/route';
import type { RespostaEnvio } from '@/app/api/ao-vivo/enviar/route';
import type { LeituraDevolucoesDia } from '@/lib/google/planilha-devolucoes';
import { placaChave, type LeituraVales, type Vale } from '@/lib/dados/vales';
import { conferirDevolucoes, textoDivergencia } from '@/lib/dados/conferencia-devolucoes';
import { Kpi, Kpis, Painel } from '@/components/dashboard/ui';
import d from '@/components/dashboard/dashboard.module.css';
import { fmtData, fmtDiaSemana, fmtMoeda, fmtNum, fmtPct } from '@/lib/dados/agregacoes';
import type { Devolucao, Entrega } from '@/lib/dados/tipos';
import type { LeituraAoVivo } from '@/lib/google/planilha-diaria';
import { consolidar } from '@/lib/regras/indicadores';
import { chave, rotuloPessoa } from '@/lib/regras/normalizacao';
import s from './ao-vivo.module.css';

/** Intervalo de atualização automática do painel. */
const INTERVALO_MS = 5 * 60_000;
/** Devoluções: acompanhamento contínuo (item 84); o servidor guarda a leitura por 45 s. */
const INTERVALO_DEV_MS = 60_000;
const chaveDev = (x: Devolucao) => `${x.data}|${x.nf}`;

const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const emAtencao = (e: Entrega) => chave(e.status).startsWith('ATEN');
/** Status RETORNANDO (azul na planilha do monitoramento). */
const emRetorno = (e: Entrega) => chave(e.status).startsWith('RETORN');
const plural = (n: number, um: string, varios: string) => `${fmtNum(n)} ${n === 1 ? um : varios}`;
const finalizada = (e: Entrega) => chave(e.status) === 'FINALIZADO';
/** Número como na planilha: zero aparece vazio nas colunas de quantidade. */
const qtd = (n: number) => (n ? fmtNum(n) : '');

function Status({ e }: { e: Entrega }) {
  const st = e.status || '';
  const tipo = emAtencao(e) ? 'atencao' : emRetorno(e) ? 'retorno' : finalizada(e) ? 'finalizado' : st ? 'outro' : 'vazio';
  return (
    <span className={s.status} data-tipo={tipo}>
      {st || 'em rota'}
    </span>
  );
}

export function AoVivo({ hoje, podeEnviar }: { hoje: string; podeEnviar: boolean }) {
  const [data, setData] = useState(hoje);
  const [leitura, setLeitura] = useState<LeituraAoVivo | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [falhaRede, setFalhaRede] = useState(false);
  const [romaneios, setRomaneios] = useState<RomaneiosDoDia | null>(null);
  const [vales, setVales] = useState<LeituraVales | null>(null);
  const [devs, setDevs] = useState<LeituraDevolucoesDia | null>(null);
  // NFs que apareceram na planilha depois que o painel abriu (destacadas como "nova").
  const vistas = useRef<Set<string> | null>(null);
  const [novas, setNovas] = useState<Set<string>>(new Set());
  const [envio, setEnvio] = useState<{ estado: 'enviando' } | { estado: 'ok'; r: RespostaEnvio } | { estado: 'erro'; msg: string } | null>(null);

  const buscarDevs = useCallback(
    (forcar = false) =>
      fetch(`/api/ao-vivo/devolucoes?data=${data}${forcar ? '&forcar=1' : ''}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: LeituraDevolucoesDia | null) => {
          if (!j || j.data !== data) return;
          setDevs(j);
          if (j.estado !== 'ok') return;
          const atuais = j.devolucoes.map(chaveDev);
          if (vistas.current) {
            const chegaram = atuais.filter((k) => !vistas.current!.has(k));
            if (chegaram.length) setNovas((n) => new Set([...n, ...chegaram]));
          }
          vistas.current = new Set(atuais);
        })
        .catch(() => undefined),
    [data],
  );

  // Troca de dia: zera as marcações de "nova" e o resultado do envio.
  useEffect(() => {
    vistas.current = null;
    setNovas(new Set());
    setEnvio(null);
  }, [data]);

  // Devoluções a cada 1 min, só com a aba do navegador visível.
  useEffect(() => {
    buscarDevs();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') buscarDevs();
    }, INTERVALO_DEV_MS);
    return () => clearInterval(t);
  }, [buscarDevs]);

  async function enviar() {
    const msg = `Enviar ${fmtData(data)} para o dashboard como está agora?\n\nOperações, devoluções, vales e custos do dia são gravados (só o que mudou). O corte das 22h corrige depois o que ainda estiver incompleto.`;
    if (!window.confirm(msg)) return;
    setEnvio({ estado: 'enviando' });
    try {
      const r = await fetch('/api/ao-vivo/enviar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.erro ?? String(r.status));
      setEnvio({ estado: 'ok', r: j });
    } catch (e) {
      setEnvio({ estado: 'erro', msg: (e as Error).message });
    }
  }

  const buscar = useCallback(
    async (forcar = false) => {
      setCarregando(true);
      if (forcar) buscarDevs(true);
      // Romaneios do Fusion (item 68): em paralelo e sem travar a planilha se falharem.
      fetch(`/api/ao-vivo/romaneios?data=${data}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => setRomaneios(j))
        .catch(() => undefined);
      // Vales do dia (itens 47 e 54): planilha própria, lida agora do Google.
      fetch(`/api/ao-vivo/vales?data=${data}${forcar ? '&forcar=1' : ''}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => setVales(j))
        .catch(() => undefined);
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
    [data, buscarDevs],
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
  const retornando = useMemo(() => entregas.filter(emRetorno), [entregas]);
  const nFinalizadas = entregas.filter(finalizada).length;
  const diaFechado = tot.pendentes === 0 && entregas.length > 0;
  const dias = useMemo(() => [...new Set([hoje, ...(leitura?.diasDisponiveis ?? [])])].sort().reverse().slice(0, 15), [hoje, leitura]);
  const inconsistencias = (leitura?.avisos ?? []).filter((a) => a.tipo !== 'informativo');
  // Reentregas saindo no dia, com a rota de hoje (pelo ID de carga da planilha).
  const rotaDoId = useMemo(() => new Map(entregas.map((e) => [e.idCarga, e])), [entregas]);
  const reentregas = romaneios?.reentregas ?? [];
  const comNfs = entregas.filter((e) => romaneios?.nfs[e.idCarga]?.length).length;
  const listaVales = useMemo(() => vales?.vales ?? [], [vales]);
  const valesPorPlaca = useMemo(() => {
    const m = new Map<string, Vale[]>();
    for (const v of listaVales) m.set(placaChave(v.placa), [...(m.get(placaChave(v.placa)) ?? []), v]);
    return m;
  }, [listaVales]);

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
          {podeEnviar && (
            <button
              type="button"
              className={d.botaoPrim}
              onClick={enviar}
              disabled={envio?.estado === 'enviando' || leitura?.estado !== 'ok'}
              title="Grava o dia como está agora; o corte das 22h corrige depois"
            >
              <DocumentExport size={16} /> {envio?.estado === 'enviando' ? 'Enviando...' : 'Enviar para o dashboard'}
            </button>
          )}
        </div>
      </div>

      <main className={d.conteudo} aria-busy={carregando}>
        <div className={s.aviso}>
          <strong>Provisório.</strong> Dados lidos agora das planilhas. Eles entram no dashboard às 22h, ou antes pelo botão{' '}
          <strong>Enviar para o dashboard</strong> (o corte das 22h corrige depois o que estiver incompleto).
        </div>

        {envio && envio.estado !== 'enviando' && <ResultadoEnvio envio={envio} onFechar={() => setEnvio(null)} />}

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
                  { rotulo: 'Ocorrências', valor: tot.retornos, cor: 'var(--amarelo)' },
                  { rotulo: 'Pendentes', valor: tot.pendentes, cor: 'var(--borda-forte)' },
                ]}
              />
              <Kpi
                rotulo="Ocorrências"
                valor={fmtNum(tot.retornos)}
                contexto={
                  <span className={s.ocorrencias}>
                    <span data-tipo="reentrega">{plural(tot.reentrega, 'reentrega', 'reentregas')}</span>
                    <span data-tipo="cancelamento">{plural(tot.cancelamento, 'cancelamento', 'cancelamentos')}</span>
                  </span>
                }
              />
              <Kpi rotulo="Rotas finalizadas" valor={fmtNum(nFinalizadas)} de={fmtNum(entregas.length)} />
              <Kpi rotulo="Em atenção" valor={fmtNum(atencao.length)} semaforo={atencao.length ? 'AMARELO' : null} contexto={atencao.length ? 'marcadas na planilha' : 'nenhuma rota marcada'} />
              <Kpi
                rotulo="Reentregas saindo"
                valor={romaneios?.lidoEm ? fmtNum(reentregas.length) : '—'}
                contexto={romaneios?.lidoEm ? 'NFs que já voltaram antes, no romaneio do dia' : 'romaneios do dia ainda não lidos'}
              />
            </Kpis>

            {reentregas.length > 0 && (
              <section className={s.bloco} data-tipo="reentrega">
                <h2>
                  <Repeat size={16} /> {plural(reentregas.length, 'reentrega saindo', 'reentregas saindo')} {data === hoje ? 'hoje' : `em ${fmtData(data)}`}
                </h2>
                <div className={s.rolagem}>
                  <table className={s.reentregas}>
                    <thead>
                      <tr>
                        <th>NF</th>
                        <th>Tentativa</th>
                        <th>Rota de hoje</th>
                        <th>Cliente</th>
                        <th>Última devolução</th>
                        <th>Último motivo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reentregas.map((x) => {
                        const op = rotaDoId.get(x.idCarga);
                        return (
                          <tr key={x.nf}>
                            <td className="mono">{x.nf}</td>
                            <td data-tentativa={x.tentativa >= 3 ? 'alta' : undefined}>{x.tentativa}ª</td>
                            <td>
                              {op ? `${op.rota} · ${op.veiculo}` : '—'} <span className="mono">({x.idCarga})</span>
                            </td>
                            <td>{x.cliente}</td>
                            <td>
                              {fmtData(x.ultimaData)}
                              {x.rotaAnterior && ` · ${x.rotaAnterior}`}
                            </td>
                            <td>{x.ultimoMotivo}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {retornando.length > 0 && (
              <BlocoRotas tipo="retorno" titulo={plural(retornando.length, 'rota retornando', 'rotas retornando')} rotas={retornando} />
            )}
            {atencao.length > 0 && (
              <BlocoRotas tipo="atencao" titulo={`${plural(atencao.length, 'rota', 'rotas')} com marcação de atenção`} rotas={atencao} />
            )}

            <Painel
              titulo="Planilha do dia"
              sub={`Aba ${leitura.aba} · mesma ordem e colunas da planilha do monitoramento · ${
                romaneios?.lidoEm
                  ? `NFs dos romaneios do Fusion lidas às ${hora(romaneios.lidoEm)} (${comNfs} de ${entregas.length} rotas; o robô lê às 06:23, 10:13 e 22:43) · clique em NFs para ver a lista`
                  : 'romaneios do Fusion do dia ainda não lidos (o robô lê às 06:23, 10:13 e 22:43)'
              }`}
            >
              <PlanilhaDoDia entregas={entregas} tot={tot} romaneios={romaneios} valesPorPlaca={valesPorPlaca} />
            </Painel>

            <DevolucoesDoDia leitura={devs} entregas={entregas} novas={novas} />

            <ValesEmRota leitura={vales} />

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

/** Rotas destacadas pelo STATUS da planilha: RETORNANDO (azul) e ATENÇÃO (laranja), nas cores da planilha. */
function BlocoRotas({ tipo, titulo, rotas }: { tipo: 'retorno' | 'atencao'; titulo: string; rotas: Entrega[] }) {
  const Icone = tipo === 'atencao' ? WarningAlt : Undo;
  return (
    <section className={s.bloco} data-tipo={tipo}>
      <h2>
        <Icone size={16} /> {titulo}
      </h2>
      <div className={s.blocoLista}>
        {rotas.map((e) => (
          <div key={`${e.idCarga}-${e.veiculo}-${e.rota}`} className={s.blocoItem}>
            <strong>{e.rota || '(sem rota)'}</strong>
            <span>
              {e.veiculo} · {rotuloPessoa(e.motorista, e.transportadoras.motorista) || 'sem motorista'}
            </span>
            <span className={s.blocoNum}>
              {fmtNum(e.realizadas)} de {fmtNum(e.pedidos)} realizadas · {fmtNum(e.pendentes)} pendente(s) · {fmtPct(e.eficiencia, 2)}
              {e.reentrega + e.cancelamento > 0 && ` · ${plural(e.reentrega + e.cancelamento, 'ocorrência', 'ocorrências')}`}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Repetição da aba do dia: mesmas colunas e ordem; linhas em atenção destacadas; quadro de totais ao final. */
function PlanilhaDoDia({ entregas, tot, romaneios, valesPorPlaca }: { entregas: Entrega[]; tot: ReturnType<typeof consolidar>; romaneios: RomaneiosDoDia | null; valesPorPlaca: Map<string, Vale[]> }) {
  const [aberta, setAberta] = useState<string | null>(null);
  const reent = new Set((romaneios?.reentregas ?? []).map((x) => x.nf));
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
              <th data-num>NFs</th>
              <th data-num>Vales</th>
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
            {entregas.map((e, i) => {
              const nfs = romaneios?.nfs[e.idCarga] ?? [];
              const nReent = nfs.filter((nf) => reent.has(nf)).length;
              const k = `${i}-${e.idCarga}`;
              return (
              <Fragment key={k}>
              <tr data-situacao={emAtencao(e) ? 'atencao' : emRetorno(e) ? 'retorno' : undefined}>
                <td className="mono">{e.veiculo}</td>
                <td>{rotuloPessoa(e.motorista, e.transportadoras.motorista)}</td>
                <td>{rotuloPessoa(e.ajudante, e.transportadoras.ajudante)}</td>
                <td>{rotuloPessoa(e.ajudante2, e.transportadoras.ajudante2)}</td>
                <td>{e.rota}</td>
                <td className="mono">{e.idCarga}</td>
                <td data-num>
                  {nfs.length ? (
                    <button type="button" className={s.nfsBotao} aria-expanded={aberta === k} onClick={() => setAberta(aberta === k ? null : k)}>
                      {nfs.length}
                      {nReent > 0 && <span className={s.nfsReent}> · {nReent} reent.</span>}
                    </button>
                  ) : (
                    ''
                  )}
                </td>
                <td data-num>{resumoVales(valesPorPlaca.get(placaChave(e.veiculo)) ?? [])}</td>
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
              {aberta === k && (
                <tr className={s.nfsLinha}>
                  <td colSpan={16}>
                    <span className="rotulo">NFs do romaneio {e.idCarga} ({nfs.length})</span>{' '}
                    {nfs.map((nf) => (
                      <span key={nf} className="mono" data-reentrega={reent.has(nf) || undefined}>
                        {nf}
                      </span>
                    ))}
                  </td>
                </tr>
              )}
              </Fragment>
              );
            })}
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

/** Resultado do "Enviar para o dashboard": um passo por fonte, com link para o dia no dashboard. */
function ResultadoEnvio({ envio, onFechar }: { envio: { estado: 'ok'; r: RespostaEnvio } | { estado: 'erro'; msg: string }; onFechar: () => void }) {
  if (envio.estado === 'erro')
    return (
      <div className={s.envio} data-estado="erro">
        <strong>Não foi possível enviar:</strong> {envio.msg}
        <button type="button" className={s.envioFechar} onClick={onFechar}>
          Fechar
        </button>
      </div>
    );
  const { r } = envio;
  const falhou = r.passos.some((p) => !p.ok);
  return (
    <div className={s.envio} data-estado={falhou ? 'parcial' : 'ok'}>
      <div className={s.envioCab}>
        <strong>
          {fmtData(r.data)} enviado ao dashboard às {hora(r.enviadoEm)}
          {falhou ? ' (com falhas)' : ''}
        </strong>
        <a className={d.botaoPrim} href={`/dashboard?visao=dia&periodo=${r.data}`}>
          Abrir o dia no dashboard
        </a>
        <button type="button" className={s.envioFechar} onClick={onFechar}>
          Fechar
        </button>
      </div>
      <ul className={s.envioPassos}>
        {r.passos.map((p) => (
          <li key={p.nome} data-ok={p.ok}>
            <strong>{p.nome}:</strong> {p.resumo}
          </li>
        ))}
      </ul>
      <p className={s.dica}>No dashboard, gere o PDF do dia. O corte das 22h relê tudo e corrige o que ainda estava incompleto.</p>
    </div>
  );
}

/**
 * Devoluções do dia (item 84): lidas da planilha online a cada 1 min. Compara com as ocorrências da planilha
 * diária (cancelamentos + reentregas): o que ainda falta registrar aparece por rota. NFs que chegaram depois
 * que o painel abriu ficam marcadas como "nova" e sobem para o topo.
 */
function DevolucoesDoDia({ leitura, entregas, novas }: { leitura: LeituraDevolucoesDia | null; entregas: Entrega[]; novas: Set<string> }) {
  if (!leitura) return null;
  const l = leitura.devolucoes;
  const reent = l.filter((x) => x.tratativa === 'REENTREGA').length;
  const canc = l.filter((x) => x.tratativa === 'CANCELAR').length;
  // Conferência da regra 57 (a mesma do sino): planilha do dia × base de devoluções, por tratativa e por placa.
  const conf = conferirDevolucoes(
    entregas.map((e) => ({ data: leitura.data, rota: e.rota, veiculo: e.veiculo, cancelamento: e.cancelamento, reentrega: e.reentrega })),
    l,
  )[0];
  const tot = (c: { canc: number; reent: number }) => c.canc + c.reent;
  const faltando = (conf?.rotas ?? []).filter((r) => tot(r.planilha) > tot(r.base));
  const outras = (conf?.rotas ?? []).filter((r) => tot(r.planilha) <= tot(r.base));
  const ordenadas = [...l].sort((a, b) => Number(novas.has(chaveDev(b))) - Number(novas.has(chaveDev(a))));
  const sub =
    leitura.estado === 'ok'
      ? `Planilha online de devoluções (BASE DEV-REENT) · lida às ${hora(leitura.lidoEm)} · atualiza a cada 1 min` +
        (!l.length && leitura.ultimaData ? ` · último dia registrado: ${fmtData(leitura.ultimaData)}` : '')
      : (leitura.mensagem ?? '');
  return (
    <Painel titulo="Devoluções do dia" sub={sub}>
      {leitura.estado === 'ok' && (
        <>
          {/* Só números da base de devoluções; o total de pedidos já vem da planilha do dia (conferido pelo Fusion). */}
          <Kpis>
            <Kpi rotulo="NFs devolvidas" valor={fmtNum(l.length)} />
            <Kpi rotulo="Reentregas" valor={fmtNum(reent)} />
            <Kpi rotulo="Cancelamentos" valor={fmtNum(canc)} semaforo={canc ? 'VERMELHO' : null} />
            <Kpi rotulo="Valor das NFs" valor={fmtMoeda(l.reduce((a, x) => a + x.valor, 0))} menor />
          </Kpis>
          {conf && (
            <div className={s.devConferencia}>
              <strong>Planilha do dia e base de devoluções não batem</strong> ({conf.tipo === 'quantidade' ? 'quantidade diferente' : 'mesmo total, tratativa diferente'}):{' '}
              {textoDivergencia(conf)}. Fica no sino de notificações até ser corrigido.
            </div>
          )}
          {faltando.length > 0 && (
            <p className={s.devFaltando}>
              <span className="rotulo">Ocorrências ainda sem NF registrada</span>
              {faltando.map((r) => (
                <span key={r.veiculo} className={s.devFaltaItem}>
                  {r.rota || '(sem rota)'} <span className="mono">{r.veiculo}</span> · {tot(r.planilha) - tot(r.base)} de {tot(r.planilha)}
                </span>
              ))}
            </p>
          )}
          {(outras.length > 0 || (conf?.semPlaca ?? 0) > 0) && (
            <p className={s.devFaltando}>
              <span className="rotulo">Base diferente da planilha</span>
              {outras.map((r) => (
                <span key={r.veiculo} className={s.devFaltaItem} data-tipo="mais">
                  {r.rota || '(sem rota)'} <span className="mono">{r.veiculo}</span> · planilha {r.planilha.canc} cancel. + {r.planilha.reent} reent. × base {r.base.canc} + {r.base.reent}
                </span>
              ))}
              {(conf?.semPlaca ?? 0) > 0 && (
                <span className={s.devFaltaItem} data-tipo="mais">
                  {conf!.semPlaca} NF(s) com placa que não está na planilha do dia
                </span>
              )}
            </p>
          )}
          {l.length > 0 ? (
            <div className={s.rolagem} style={{ marginTop: 12 }}>
              <table className={s.planilha}>
                <thead>
                  <tr>
                    {/* Mesmas colunas e ordem da BASE DEV-REENT (a data é a do dia escolhido). */}
                    <th>NF</th>
                    <th data-num>Valor NF</th>
                    <th>Cliente</th>
                    <th>Rota</th>
                    <th>Ajudantes</th>
                    <th>Motorista</th>
                    <th>Veículo</th>
                    <th>Conferente</th>
                    <th>Motivo da devolução</th>
                    <th>Setor responsável</th>
                    <th>RCA</th>
                    <th>Observação</th>
                    <th>Tratativa</th>
                  </tr>
                </thead>
                <tbody>
                  {ordenadas.map((x) => {
                    const nova = novas.has(chaveDev(x));
                    return (
                      <tr key={chaveDev(x)} data-nova={nova || undefined}>
                        <td className="mono">
                          {x.nf}
                          {nova && <span className={s.devNova}>nova</span>}
                        </td>
                        <td data-num>{fmtMoeda(x.valor)}</td>
                        <td style={{ textAlign: 'left' }}>{x.cliente}</td>
                        <td>{x.rota}</td>
                        <td>{x.ajudantes}</td>
                        <td>{x.motorista}</td>
                        <td className="mono">{x.veiculo}</td>
                        <td>{x.conferente}</td>
                        <td style={{ textAlign: 'left' }}>{x.motivo}</td>
                        <td>{x.setor}</td>
                        <td>{x.rca}</td>
                        <td style={{ textAlign: 'left', whiteSpace: 'normal', minWidth: 220 }}>{x.observacao}</td>
                        <td data-trat={x.tratativa}>{x.tratativa}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={s.dica}>Nenhuma devolução registrada para este dia ainda. Assim que o setor lançar, elas aparecem aqui.</p>
          )}
        </>
      )}
    </Painel>
  );
}

/** "3 · 2 ok" = 3 vales na placa, 2 realizados (STATUS SIM). Vazio quando a placa não leva vale. */
function resumoVales(l: Vale[]) {
  if (!l.length) return '';
  const ok = l.filter((v) => v.status === 'SIM').length;
  return ok ? `${l.length} · ${ok} ok` : String(l.length);
}

/**
 * Vales em rota (itens 47 e 54): o que sai além dos pedidos da rota padrão. Vale = documento com código
 * próprio para resolver um problema da entrega original (reposição, coleta ou troca). Lido agora da planilha
 * "VALES (ACOMPANHAMENTO)", que começa a ser preenchida ao longo do dia.
 */
function ValesEmRota({ leitura }: { leitura: LeituraVales | null }) {
  if (!leitura) return null;
  const l = leitura.vales;
  const sim = l.filter((v) => v.status === 'SIM').length;
  const nao = l.filter((v) => v.status === 'NÃO').length;
  return (
    <Painel
      titulo="Vales em rota"
      sub={leitura.estado === 'ok' ? `Aba ${leitura.aba} da planilha de vales · lida às ${hora(leitura.lidoEm)}` : leitura.mensagem ?? ''}
    >
      {leitura.estado === 'ok' && (
        <>
          <Kpis>
            <Kpi rotulo="Vales" valor={fmtNum(l.length)} contexto={`em ${new Set(l.map((v) => placaChave(v.placa)).filter(Boolean)).size} veículo(s)`} />
            <Kpi rotulo="Realizados" valor={fmtNum(sim)} contexto={l.length ? `${fmtPct(sim / l.length, 0)} dos vales` : ''} />
            <Kpi rotulo="Não realizados" valor={fmtNum(nao)} semaforo={nao ? 'VERMELHO' : null} contexto="com motivo na planilha" />
            <Kpi rotulo="Sem retorno" valor={fmtNum(l.length - sim - nao)} contexto="STATUS ainda vazio: volta em outro dia" />
            <Kpi rotulo="Reprogramados" valor={fmtNum(l.filter((v) => (v.idasAnteriores ?? 0) > 0).length)} contexto="vales que já saíram em outro dia" />
          </Kpis>
          <div className={s.rolagem} style={{ marginTop: 12 }}>
            <table className={s.planilha}>
              <thead>
                <tr>
                  <th>Placa</th>
                  <th>Motorista</th>
                  <th>Ajudante</th>
                  <th>Código</th>
                  <th>Ida</th>
                  <th>Cliente</th>
                  <th>Rota</th>
                  <th>Status</th>
                  <th>Motivo</th>
                </tr>
              </thead>
              <tbody>
                {l.map((v) => (
                  <tr key={`${v.codigo}-${v.n}`} data-vale={v.status === 'SIM' ? 'sim' : v.status === 'NÃO' ? 'nao' : undefined}>
                    <td className="mono">{v.placa}</td>
                    <td>{v.motorista}</td>
                    <td>{v.ajudante}</td>
                    <td className="mono">{v.codigo}</td>
                    <td style={(v.idasAnteriores ?? 0) >= 2 ? { color: 'var(--vermelho)', fontWeight: 700 } : undefined}>{(v.idasAnteriores ?? 0) + 1}ª</td>
                    <td style={{ textAlign: 'left' }}>{v.cliente}</td>
                    <td>{v.rota}</td>
                    <td>{v.status ?? 'sem retorno'}</td>
                    <td style={{ textAlign: 'left', whiteSpace: 'normal' }}>{v.motivo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Painel>
  );
}
