'use client';

import { Edit, Renew, Settings } from '@carbon/icons-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import s from '@/components/comum/pagina.module.css';
import p from '@/components/comum/painel.module.css';
import { CATEGORIAS, COR_CATEGORIA, fmtDias, fmtMedia, type AlertaAereo, type AlertaPicking, type Categoria, type ParametrosPicking } from '@/lib/estoque/consolidado';
import { GALPOES, fmtQtd } from '@/lib/estoque/picking';
import e from './estoque.module.css';
import { PopupCapacidade, PopupParametros } from './ParametrosPicking';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const COR_FAIXA = { critica: COR_CATEGORIA.RUPTURA, alerta: COR_CATEGORIA.ATENÇÃO } as const;
const pct = (n: number) => `${String(n).replace('.', ',')}%`;
const linkProduto = (codigo: string) => `/estoque/consulta?codigo=${encodeURIComponent(codigo)}`;

interface Dados {
  picking: AlertaPicking[];
  aereo: AlertaAereo[];
  lidoEm: Record<string, string>;
  parametros: ParametrosPicking;
}

/**
 * Alerta de saldo do Estoque (09/12/2026), em duas vistas:
 *  - Picking: produtos com o saldo de chão (WMS, nível 0) abaixo de 75% ou de 50% da capacidade de referência (média
 *    diária × dias da curva), com o saldo do aéreo do mesmo galpão para repor;
 *  - Aéreo: dias de estoque do pulmão (saldo no aéreo ÷ média diária), nas faixas do Compras.
 * Regras em lib/estoque/consolidado.ts. Parâmetros (dias por curva e faixas) no botão Parâmetros, e a capacidade de
 * um produto no lápis da coluna Capacidade (operador e administrador; 09/12/2026).
 */
export function Alertas({ podeEditar }: { podeEditar: boolean }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(false);
  const [vista, setVista] = useState<'picking' | 'aereo'>('picking');
  const [galpao, setGalpao] = useState('');
  const [faixa, setFaixa] = useState<'' | 'critica' | 'alerta'>('');
  const [vendoParametros, setVendoParametros] = useState(false);
  const [capacidade, setCapacidade] = useState<AlertaPicking | null>(null);
  const [categoria, setCategoria] = useState<'' | Categoria>('');
  const [busca, setBusca] = useState('');

  const carregar = useCallback(async (atualizar = false) => {
    setErro('');
    setLendo(true);
    try {
      const r = await fetch(`/api/estoque/alertas${atualizar ? '?atualizar=1' : ''}`, { cache: 'no-store' });
      const j = (await r.json()) as Partial<Dados> & { erro?: string };
      if (!r.ok || !j.picking || !j.aereo) throw new Error(j.erro ?? 'Erro ao calcular os alertas.');
      setDados(j as Dados);
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Erro ao calcular os alertas.');
    } finally {
      setLendo(false);
    }
  }, []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  const t = busca.trim().toUpperCase();
  const casa = (x: { codigo: string; descricao: string }) => !t || x.codigo.includes(t) || x.descricao.toUpperCase().includes(t);
  const picking = useMemo(
    () => (dados?.picking ?? []).filter((x) => (!galpao || x.galpao === Number(galpao)) && (!faixa || x.faixa === faixa) && casa(x)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dados, galpao, faixa, t],
  );
  const aereo = useMemo(
    () => (dados?.aereo ?? []).filter((x) => (!galpao || x.galpao === Number(galpao)) && (!categoria || x.categoria === categoria) && casa(x)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dados, galpao, categoria, t],
  );
  const doGalpao = <T extends { galpao: number }>(l: T[]) => l.filter((x) => !galpao || x.galpao === Number(galpao));
  const contaFaixa = (f: 'critica' | 'alerta') => doGalpao(dados?.picking ?? []).filter((x) => x.faixa === f).length;
  const contaCategoria = (c: Categoria) => doGalpao(dados?.aereo ?? []).filter((x) => x.categoria === c).length;
  const leituras = dados ? GALPOES.filter((g) => dados.lidoEm[g]).map((g) => `GP ${g} ${quando(dados.lidoEm[g])}`) : [];

  return (
    <main className={s.pagina} style={{ maxWidth: 1500 }}>
      <div className={e.cabecalho}>
        <div>
          <h1 className={s.titulo}>Alerta de saldo</h1>
          <p className={s.sub}>
            Picking abaixo das faixas da capacidade de referência (Parâmetros), para repor do pulmão; e os dias de estoque do aéreo, nas faixas do Compras. Saldos da última
            leitura do WMS{leituras.length ? ` (${leituras.join(' · ')})` : ''}; vendas e estoque da última coleta do SIG2000.
          </p>
        </div>
        <div className={e.botoesCabecalho}>
          <button className={p.botao} onClick={() => setVendoParametros(true)}>
            <Settings size={16} /> Parâmetros
          </button>
          <button className={p.botao} onClick={() => carregar(true)} disabled={lendo}>
            <Renew size={16} /> {lendo ? 'Calculando…' : 'Recalcular'}
          </button>
        </div>
      </div>

      <div className={e.abas} role="tablist" aria-label="Vistas">
        <button type="button" role="tab" className={e.aba} aria-selected={vista === 'picking'} onClick={() => setVista('picking')}>
          Picking (reposição){dados ? ` · ${doGalpao(dados.picking).length}` : ''}
        </button>
        <button type="button" role="tab" className={e.aba} aria-selected={vista === 'aereo'} onClick={() => setVista('aereo')}>
          Aéreo (dias de estoque){dados ? ` · ${doGalpao(dados.aereo).length}` : ''}
        </button>
      </div>

      <div className={e.filtros}>
        <label>
          <span className="rotulo">Buscar</span>
          <input value={busca} onChange={(x) => setBusca(x.target.value)} placeholder="Código ou descrição" aria-label="Buscar" />
        </label>
        <label>
          <span className="rotulo">Galpão</span>
          <select value={galpao} onChange={(x) => setGalpao(x.target.value)} aria-label="Galpão">
            <option value="">Todos</option>
            {GALPOES.map((g) => (
              <option key={g} value={g}>
                GP {g}
              </option>
            ))}
          </select>
        </label>
        {vista === 'picking' ? (
          <label>
            <span className="rotulo">Faixa</span>
            <select value={faixa} onChange={(x) => setFaixa(x.target.value as typeof faixa)} aria-label="Faixa">
              <option value="">
                Abaixo de {pct(dados?.parametros.faixaAlerta ?? 75)} ({dados ? contaFaixa('critica') + contaFaixa('alerta') : 0})
              </option>
              <option value="critica">
                Abaixo de {pct(dados?.parametros.faixaCritica ?? 50)} ({dados ? contaFaixa('critica') : 0})
              </option>
              <option value="alerta">
                Entre {pct(dados?.parametros.faixaCritica ?? 50)} e {pct(dados?.parametros.faixaAlerta ?? 75)} ({dados ? contaFaixa('alerta') : 0})
              </option>
            </select>
          </label>
        ) : (
          <label>
            <span className="rotulo">Categoria</span>
            <select value={categoria} onChange={(x) => setCategoria(x.target.value as typeof categoria)} aria-label="Categoria">
              <option value="">Todas</option>
              {CATEGORIAS.map((c) => (
                <option key={c} value={c}>
                  {c} ({dados ? contaCategoria(c) : 0})
                </option>
              ))}
            </select>
          </label>
        )}
        {dados && (
          <span className={e.contagem}>
            {vista === 'picking'
              ? `Capacidade = a definida no produto ou média diária × dias da curva (A ${dados.parametros.dias.A}, B ${dados.parametros.dias.B}, C ${dados.parametros.dias.C})`
              : 'Dias = saldo no aéreo ÷ média diária · faixas do Compras: ruptura < 1, crítico < 10, atenção < 40, ok < 65'}
          </span>
        )}
      </div>

      {erro && <div className={p.erro}>{erro}</div>}

      <div className={e.tabelaCaixa}>
        {vista === 'picking' ? (
          <table className={e.tabela}>
            <thead>
              <tr>
                <th>GP</th>
                <th>Picking</th>
                <th>Código</th>
                <th>Descrição</th>
                <th>Curva</th>
                <th data-num>Média/dia</th>
                <th data-num>Capacidade</th>
                <th data-num>Saldo picking</th>
                <th data-num>%</th>
                <th data-num>Aéreo</th>
                <th>Repor de</th>
              </tr>
            </thead>
            <tbody>
              {picking.map((x) => (
                <tr key={`${x.galpao}|${x.codigo}`}>
                  <td>{x.galpao}</td>
                  <td className={e.mono} title={x.enderecosWmsFora.length ? `No WMS o produto está em ${x.enderecosWmsFora.join(', ')} (ver Divergências)` : undefined}>
                    {x.enderecos.join(', ')}
                    {x.enderecosWmsFora.length > 0 && (
                      <span className={e.selo} data-tipo="repetido">
                        WMS em outro endereço
                      </span>
                    )}
                  </td>
                  <td className={e.mono}>
                    <Link href={linkProduto(x.codigo)}>{x.codigo}</Link>
                  </td>
                  <td className={e.descricao} title={x.descricao}>
                    {x.descricao}
                  </td>
                  <td>{x.curva}</td>
                  <td data-num>{fmtMedia(x.media)}</td>
                  <td data-num>
                    <span
                      className={e.capacidade}
                      data-fonte={x.capacidadeFonte}
                      title={x.capacidadeFonte === 'produto' ? 'Capacidade definida no produto' : `Média diária × ${dados?.parametros.dias[x.curva]} dias (curva ${x.curva})`}
                    >
                      {fmtQtd(x.capacidade)}
                      {podeEditar && (
                        <button className={e.botaoIcone} onClick={() => setCapacidade(x)} aria-label={`Definir a capacidade de ${x.codigo}`} title="Definir a capacidade do produto">
                          <Edit size={14} />
                        </button>
                      )}
                    </span>
                  </td>
                  <td data-num>
                    {fmtQtd(x.saldoPicking)}
                    {x.um ? ` ${x.um}` : ''}
                  </td>
                  <td data-num>
                    <span className={e.selo} style={{ color: COR_FAIXA[x.faixa] }} title={`Abaixo de ${pct(x.faixa === 'critica' ? (dados?.parametros.faixaCritica ?? 50) : (dados?.parametros.faixaAlerta ?? 75))}`}>
                      {Math.floor(x.percentual)}%
                    </span>
                  </td>
                  <td data-num>{x.saldoAereo ? fmtQtd(x.saldoAereo) : <span className={e.semDado}>sem aéreo</span>}</td>
                  <td className={e.mono}>{x.enderecosAereo.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className={e.tabela}>
            <thead>
              <tr>
                <th>GP</th>
                <th>Código</th>
                <th>Descrição</th>
                <th data-num>Saldo aéreo</th>
                <th data-num>Endereços</th>
                <th data-num>Média/dia</th>
                <th data-num>Dias</th>
                <th>Categoria</th>
                <th data-num>Estoque SIG</th>
              </tr>
            </thead>
            <tbody>
              {aereo.map((x) => (
                <tr key={`${x.galpao}|${x.codigo}`}>
                  <td>{x.galpao}</td>
                  <td className={e.mono}>
                    <Link href={linkProduto(x.codigo)}>{x.codigo}</Link>
                  </td>
                  <td className={e.descricao} title={x.descricao}>
                    {x.descricao}
                  </td>
                  <td data-num>
                    {fmtQtd(x.saldoAereo)}
                    {x.um ? ` ${x.um}` : ''}
                  </td>
                  <td data-num>{x.enderecos}</td>
                  <td data-num>{fmtMedia(x.media)}</td>
                  <td data-num>{fmtDias(x.dias)}</td>
                  <td>
                    <span className={e.selo} style={{ color: COR_CATEGORIA[x.categoria] }}>
                      {x.categoria}
                    </span>
                  </td>
                  <td data-num>{fmtQtd(x.estoqueSig)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!dados && !erro && <div className={e.vazio}>Calculando os alertas…</div>}
        {dados && (vista === 'picking' ? picking : aereo).length === 0 && <div className={e.vazio}>Nenhum produto com esse filtro.</div>}
      </div>

      {vendoParametros && (
        <PopupParametros
          podeEditar={podeEditar}
          onFechar={() => setVendoParametros(false)}
          onSalvou={() => {
            setVendoParametros(false);
            carregar();
          }}
        />
      )}
      {capacidade && (
        <PopupCapacidade
          codigo={capacidade.codigo}
          descricao={capacidade.descricao}
          definida={capacidade.capacidadeFonte === 'produto' ? capacidade.capacidade : null}
          porCurva={capacidade.capacidadeFonte === 'curva' ? capacidade.capacidade : Math.ceil(capacidade.media * (dados?.parametros.dias[capacidade.curva] ?? 0))}
          curva={capacidade.curva}
          diasCurva={dados?.parametros.dias[capacidade.curva]}
          onFechar={() => setCapacidade(null)}
          onSalvou={() => {
            setCapacidade(null);
            carregar();
          }}
        />
      )}
    </main>
  );
}
