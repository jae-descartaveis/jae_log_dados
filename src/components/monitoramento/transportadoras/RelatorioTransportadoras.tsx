'use client';

import { ChevronLeft, ChevronRight, Printer } from '@carbon/icons-react';
import Link from 'next/link';
import p from '@/components/comum/painel.module.css';
import { chaveDoPeriodo, fmtData, fmtMoeda, fmtNum, fmtPeriodo } from '@/lib/monitoramento/dados/agregacoes';
import type { DadosTransportadoras } from '@/lib/monitoramento/dados/transportadoras';
import { resumirPorTransportadora } from '@/lib/monitoramento/regras/custo-transportadora';
import s from './relatorio.module.css';

/**
 * CUSTO POR TRANSPORTADORA do dia ou da semana (pedido de 10/12/2026): resumo por transportadora, os
 * romaneios de cada uma e, à parte, os ajudantes da Conecta. Vale o valor do Fusion assim que o romaneio sai
 * (primeira leitura); a tabela (migração 0053) só explica o valor. O layout final segue o PDF padrão (a receber).
 */
export function RelatorioTransportadoras({ visao, periodo, intervalo, dados }: { visao: 'dia' | 'semana'; periodo: string; intervalo: { de: string; ate: string }; dados: DadosTransportadoras }) {
  const somar = (iso: string, dias: number) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
  };
  const passo = visao === 'dia' ? 1 : 7;
  const link = (v: 'dia' | 'semana', data: string) => `/transportadoras?visao=${v}&periodo=${chaveDoPeriodo(v, data)}`;
  const linhas = dados.linhas;
  const resumo = resumirPorTransportadora(linhas);
  const transportadoras = resumo.filter((r) => r.transportadora !== 'CONECTA');
  const conecta = resumo.find((r) => r.transportadora === 'CONECTA');
  const totalGeral = resumo.reduce((a, r) => a + r.total, 0);
  const porTransp = (t: string) => linhas.filter((l) => l.transportadora === t).sort((a, b) => a.data.localeCompare(b.data) || a.idCarga.localeCompare(b.idCarga));
  const comConecta = linhas.filter((l) => l.valorConecta > 0).sort((a, b) => a.data.localeCompare(b.data) || a.idCarga.localeCompare(b.idCarga));
  const conferir = linhas.filter((l) => l.transportadora && l.pontos.length);

  return (
    <main className={s.pagina}>
      <div className={s.barra}>
        <div className={s.navData}>
          <Link href={link(visao, somar(intervalo.de, -passo))} className={p.botao} aria-label="Período anterior">
            <ChevronLeft size={16} />
          </Link>
          <Link href={link(visao, somar(intervalo.de, passo))} className={p.botao} aria-label="Próximo período">
            <ChevronRight size={16} />
          </Link>
          <div className={s.modo}>
            <Link href={link('dia', intervalo.ate)} className={visao === 'dia' ? p.botaoPrim : p.botao}>
              Dia
            </Link>
            <Link href={link('semana', intervalo.de)} className={visao === 'semana' ? p.botaoPrim : p.botao}>
              Semana
            </Link>
          </div>
        </div>
        <button className={p.botaoPrim} onClick={() => window.print()}>
          <Printer size={16} /> Imprimir
        </button>
      </div>

      <article className={s.folha}>
        <header className={s.cab}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marca/logo-provisoria.png" alt="JAE Descartáveis" className={s.logo} />
          <div className={s.tituloBloco}>
            <h1 className={s.titulo}>Custo por transportadora</h1>
            <div className={s.data}>
              {visao === 'dia' ? 'Dia' : 'Semana'} {fmtPeriodo(visao, periodo)}
            </div>
          </div>
          <div className={s.carros}>
            <span className="rotulo">Custo total</span>
            <strong>{fmtMoeda(totalGeral)}</strong>
          </div>
        </header>

        {!dados.disponivel ? (
          <p className={s.vazio}>A tabela de valores das transportadoras ainda não está no banco (migração 0053).</p>
        ) : (
          <>
            <table className={s.tabela}>
              <thead>
                <tr>
                  <th>Transportadora</th>
                  <th data-num>Romaneios</th>
                  <th data-num>Frete</th>
                  <th data-num>Ajudantes</th>
                  <th data-num>Valor ajudantes</th>
                  <th data-num>Preço não padrão</th>
                  <th data-num>Total</th>
                </tr>
              </thead>
              <tbody>
                {resumo.map((r) => (
                  <tr key={r.transportadora}>
                    <td className={s.marca}>{r.transportadora === 'CONECTA' ? 'CONECTA (ajudantes)' : r.transportadora}</td>
                    <td data-num>{fmtNum(r.romaneios)}</td>
                    <td data-num>{r.transportadora === 'CONECTA' ? '' : fmtMoeda(r.frete)}</td>
                    <td data-num>{fmtNum(r.ajudantes)}</td>
                    <td data-num>{fmtMoeda(r.valorAjudantes)}</td>
                    <td data-num>{r.foraDaTabela ? fmtMoeda(r.valorForaDaTabela) : ''}</td>
                    <td data-num>{fmtMoeda(r.total)}</td>
                  </tr>
                ))}
                {resumo.length === 0 && (
                  <tr>
                    <td colSpan={7} className={s.vazio}>
                      Nenhum romaneio de transportadora neste período.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total geral</td>
                  <td data-num>{fmtNum(transportadoras.reduce((a, r) => a + r.romaneios, 0))}</td>
                  <td data-num>{fmtMoeda(transportadoras.reduce((a, r) => a + r.frete, 0))}</td>
                  <td data-num>{fmtNum(resumo.reduce((a, r) => a + r.ajudantes, 0))}</td>
                  <td data-num>{fmtMoeda(resumo.reduce((a, r) => a + r.valorAjudantes, 0))}</td>
                  <td data-num>{fmtMoeda(resumo.reduce((a, r) => a + r.valorForaDaTabela, 0))}</td>
                  <td data-num>{fmtMoeda(totalGeral)}</td>
                </tr>
              </tfoot>
            </table>

            {transportadoras.map((r) => (
              <section key={r.transportadora} className={s.secao}>
                <div className={s.secaoTitulo}>
                  <span>{r.transportadora}</span>
                  <span>{fmtMoeda(r.total)}</span>
                </div>
                <table className={s.tabela}>
                  <thead>
                    <tr>
                      {visao === 'semana' && <th>Data</th>}
                      <th>Romaneio</th>
                      <th>Veículo</th>
                      <th>Rota</th>
                      <th data-num>Km</th>
                      <th>Ajudantes</th>
                      <th data-num>Base</th>
                      <th data-num>Km extra</th>
                      <th data-num>Ajud. cobrados</th>
                      <th data-num>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {porTransp(r.transportadora).map((l) => (
                      <tr key={`${l.data}-${l.idCarga}`}>
                        {visao === 'semana' && <td>{fmtData(l.data)}</td>}
                        <td className="mono">{l.idCarga}</td>
                        <td>{l.tipoVeiculo ?? ''}</td>
                        <td>{l.rota || l.destino || ''}</td>
                        <td data-num>{l.km === null ? '' : fmtNum(Math.round(l.km))}</td>
                        <td>
                          {l.ajudantes
                            .filter((a) => a.vinculo !== 'conecta')
                            .map((a) => a.nome)
                            .join(', ')}
                        </td>
                        <td data-num>{l.explicado ? fmtMoeda(l.base ?? 0) : 'preço não padrão'}</td>
                        <td data-num>{l.explicado ? fmtMoeda(l.kmExcedente) : ''}</td>
                        <td data-num>
                          {l.explicado
                            ? l.ajudantesCobrados
                              ? `${fmtMoeda(l.valorAjudantes ?? 0)} (${l.ajudantesCobrados} × ${fmtMoeda(l.taxaAjudante ?? 0)})`
                              : fmtMoeda(0)
                            : ''}
                        </td>
                        <td data-num>
                          {l.fusionPrimeiro === null ? '—' : fmtMoeda(l.total)}
                          {l.pontos.length ? ' *' : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))}

            {conecta && (
              <section className={s.secao}>
                <div className={s.secaoTitulo}>
                  <span>Conecta (ajudantes)</span>
                  <span>{fmtMoeda(conecta.total)}</span>
                </div>
                <table className={s.tabela}>
                  <thead>
                    <tr>
                      {visao === 'semana' && <th>Data</th>}
                      <th>Romaneio</th>
                      <th>Veículo</th>
                      <th>Rota</th>
                      <th>Ajudantes</th>
                      <th data-num>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comConecta.map((l) => (
                      <tr key={`${l.data}-${l.idCarga}`}>
                        {visao === 'semana' && <td>{fmtData(l.data)}</td>}
                        <td className="mono">{l.idCarga}</td>
                        <td>{l.transportadora ?? 'JAE'}</td>
                        <td>{l.rota || l.destino || ''}</td>
                        <td>
                          {l.ajudantes
                            .filter((a) => a.vinculo === 'conecta')
                            .map((a) => a.nome)
                            .join(', ')}
                        </td>
                        <td data-num>{fmtMoeda(l.valorConecta)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            {(conferir.length > 0 || dados.aConfirmar.length > 0) && (
              <div className={s.notas}>
                {conferir.length > 0 && (
                  <>
                    <strong>* {fmtNum(conferir.length)} romaneio(s) a conferir:</strong>
                    <ul>
                      {conferir.map((l) => (
                        <li key={`${l.data}-${l.idCarga}`}>
                          {fmtData(l.data)} · {l.idCarga} · {l.transportadora}: {l.pontos.join(' ')}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {dados.aConfirmar.length > 0 && (
                  <>
                    <strong>Valores da tabela ainda a confirmar:</strong>
                    <ul>
                      {dados.aConfirmar.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </>
        )}
        <footer className={s.rodape}>
          Gerado em {new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · Sistemas de Logística JAE · valor do Fusion assim que o romaneio sai (primeira leitura); alterações posteriores do Fusion não entram
        </footer>
      </article>
    </main>
  );
}
