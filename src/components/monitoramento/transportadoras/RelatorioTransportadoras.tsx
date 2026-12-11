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
 * (primeira leitura); a tabela (migração 0053) só explica o valor.
 * Dois modos: DETALHADO, no formato do "Relatório Apuração de Frete - Transportadora" (PDF padrão recebido em
 * 11/12/2026), com as partes do valor a mais; CONSOLIDADO, mais curto, para olhar rápido.
 */
type Modo = 'detalhado' | 'consolidado';
const fmtDec = (x: number, casas: number) => x.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

export function RelatorioTransportadoras({
  modo,
  visao,
  periodo,
  intervalo,
  dados,
}: {
  modo: Modo;
  visao: 'dia' | 'semana';
  periodo: string;
  intervalo: { de: string; ate: string };
  dados: DadosTransportadoras;
}) {
  const somar = (iso: string, dias: number) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
  };
  const passo = visao === 'dia' ? 1 : 7;
  const link = (v: 'dia' | 'semana', data: string, m: Modo = modo) =>
    `/transportadoras?visao=${v}&periodo=${chaveDoPeriodo(v, data)}${m === 'consolidado' ? '&modo=consolidado' : ''}`;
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
          <div className={s.modo}>
            <Link href={link(visao, intervalo.de, 'detalhado')} className={modo === 'detalhado' ? p.botaoPrim : p.botao}>
              Detalhado
            </Link>
            <Link href={link(visao, intervalo.de, 'consolidado')} className={modo === 'consolidado' ? p.botaoPrim : p.botao}>
              Consolidado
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
            <h1 className={s.titulo}>{modo === 'detalhado' ? 'Apuração de frete - transportadora' : 'Custo por transportadora'}</h1>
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
            {modo === 'detalhado' && <Detalhado linhas={linhas} transportadoras={transportadoras.map((r) => r.transportadora)} />}
            {modo === 'consolidado' && <>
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
            </>}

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

type Linha = DadosTransportadoras['linhas'][number];
const soma = (l: Linha[], f: (x: Linha) => number | null | undefined) => l.reduce((a, x) => a + (f(x) ?? 0), 0);
const pct = (custo: number, valor: number) => (valor > 0 ? `${fmtDec((custo / valor) * 100, 2)}%` : '—');

/** Modo detalhado: as colunas do PDF padrão (Apuração de Frete) e, a mais, base, km extra e ajudantes cobrados. */
function Detalhado({ linhas, transportadoras }: { linhas: Linha[]; transportadoras: string[] }) {
  const todas = linhas.filter((l) => l.transportadora);
  const custoTotal = soma(todas, (x) => x.total);
  const valorTotal = soma(todas, (x) => x.valorCarga);
  return (
    <>
      {transportadoras.map((t) => {
        const ls = todas.filter((l) => l.transportadora === t).sort((a, b) => a.data.localeCompare(b.data) || a.idCarga.localeCompare(b.idCarga));
        const custo = soma(ls, (x) => x.total);
        const valor = soma(ls, (x) => x.valorCarga);
        return (
          <section key={t} className={s.secao}>
            <div className={s.secaoTitulo}>
              <span>Transportadora: {t}</span>
              <span>{fmtMoeda(custo)}</span>
            </div>
            <table className={s.tabela}>
              <thead>
                <tr>
                  <th>ID romaneio</th>
                  <th>Data saída</th>
                  <th data-num>Valor carga</th>
                  <th>Carga ERP</th>
                  <th>Destino</th>
                  <th>Veículo</th>
                  <th data-num>Entregas</th>
                  <th data-num>Peso</th>
                  <th data-num>Km</th>
                  <th data-num>Base</th>
                  <th data-num>Km extra</th>
                  <th data-num>Ajud. cobrados</th>
                  <th data-num>Custo frete</th>
                </tr>
              </thead>
              <tbody>
                {ls.map((l) => (
                  <tr key={`${l.data}-${l.idCarga}`}>
                    <td className="mono">{l.idCarga}</td>
                    <td>{fmtData(l.data)}</td>
                    <td data-num>{l.valorCarga == null ? '' : fmtDec(l.valorCarga, 2)}</td>
                    <td className="mono">{l.cargaErp ?? ''}</td>
                    <td>{l.destino || l.rota || ''}</td>
                    <td className="mono">{l.placa ?? ''}</td>
                    <td data-num>{l.entregas == null ? '' : fmtNum(l.entregas)}</td>
                    <td data-num>{l.peso == null ? '' : fmtDec(l.peso, 2)}</td>
                    <td data-num>{l.km === null ? '' : fmtDec(l.km, 3)}</td>
                    <td data-num>{l.explicado ? fmtDec(l.base ?? 0, 2) : 'não padrão'}</td>
                    <td data-num>{l.explicado ? fmtDec(l.kmExcedente, 2) : ''}</td>
                    <td data-num>{l.explicado ? (l.ajudantesCobrados ? `${fmtDec(l.valorAjudantes ?? 0, 2)} (${l.ajudantesCobrados})` : fmtDec(0, 2)) : ''}</td>
                    <td data-num>
                      {l.fusionPrimeiro === null ? '—' : fmtDec(l.total, 2)}
                      {l.pontos.length ? ' *' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Valor pedidos {fmtMoeda(valor)}</td>
                  <td colSpan={4}>Custo / valor carga {pct(custo, valor)}</td>
                  <td data-num>{fmtNum(soma(ls, (x) => x.entregas))}</td>
                  <td data-num>{fmtDec(soma(ls, (x) => x.peso), 2)}</td>
                  <td data-num>{fmtDec(soma(ls, (x) => x.km), 3)}</td>
                  <td data-num>{fmtDec(soma(ls, (x) => (x.explicado ? x.base : 0)), 2)}</td>
                  <td data-num>{fmtDec(soma(ls, (x) => (x.explicado ? x.kmExcedente : 0)), 2)}</td>
                  <td data-num>{fmtDec(soma(ls, (x) => (x.explicado ? x.valorAjudantes : 0)), 2)}</td>
                  <td data-num>{fmtMoeda(custo)}</td>
                </tr>
              </tfoot>
            </table>
          </section>
        );
      })}
      {todas.length === 0 && <p className={s.vazio}>Nenhum romaneio de transportadora neste período.</p>}
      {todas.length > 0 && (
        <table className={`${s.tabela} ${s.totais}`}>
          <tbody>
            <tr>
              <th>Total km previsto</th>
              <td data-num>{fmtDec(soma(todas, (x) => x.km), 2)}</td>
              <th>Custo total frete</th>
              <td data-num>{fmtMoeda(custoTotal)}</td>
            </tr>
            <tr>
              <th>Valor pedidos (R$)</th>
              <td data-num>{fmtDec(valorTotal, 2)}</td>
              <th>Custo / valor carga (%)</th>
              <td data-num>{pct(custoTotal, valorTotal)}</td>
            </tr>
          </tbody>
        </table>
      )}
    </>
  );
}
