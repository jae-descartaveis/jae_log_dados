'use client';

import { Location } from '@carbon/icons-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import s from '@/components/comum/pagina.module.css';
import p from '@/components/comum/painel.module.css';
import { fmtDias, fmtEnd, type PosicaoAereo } from '@/lib/estoque/consolidado';
import { GALPOES, fmtQtd, ladoDaRua, type Galpao } from '@/lib/estoque/picking';
import e from './estoque.module.css';
import { EscolhaGalpao, PopupEndereco } from './Picking';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

/**
 * Aéreo do Estoque (09/12/2026): os endereços de pulmão (WMS, nível 1 para cima) de cada galpão, no mesmo formato do
 * Picking (aba Galpões com as ilustrações e uma aba por galpão). Só leitura: a fonte é a leitura do WMS que o robô faz
 * de hora em hora; descrição e estoque do SIG vêm da última coleta. Dias = saldo do endereço ÷ média diária de venda.
 */
export function Aereo({ galpaoInicial }: { galpaoInicial: Galpao | null }) {
  const router = useRouter();
  const [galpao, setGalpao] = useState<Galpao | null>(galpaoInicial);
  const [lista, setLista] = useState<PosicaoAereo[] | null>(null);
  const [lidoEm, setLidoEm] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [rua, setRua] = useState('');
  const [nivel, setNivel] = useState('');
  const [situacao, setSituacao] = useState<'' | 'ocupadas' | 'vazias'>('');
  const [vendo, setVendo] = useState<PosicaoAereo | null>(null);

  const carregar = useCallback(async (g: Galpao) => {
    setErro('');
    try {
      const r = await fetch(`/api/estoque/aereo?galpao=${g}`, { cache: 'no-store' });
      const j = (await r.json()) as { posicoes?: PosicaoAereo[]; lidoEm?: string | null; erro?: string };
      if (!r.ok || !j.posicoes) throw new Error(j.erro ?? 'Erro ao ler o aéreo.');
      setLista(j.posicoes);
      setLidoEm(j.lidoEm ?? null);
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Erro ao ler o aéreo.');
      setLista([]);
    }
  }, []);

  useEffect(() => {
    setLista(null);
    if (galpao) carregar(galpao);
  }, [galpao, carregar]);

  const trocarGalpao = (g: Galpao | null) => {
    setGalpao(g);
    setRua('');
    setNivel('');
    router.replace(g ? `/estoque/aereo?galpao=${g}` : '/estoque/aereo', { scroll: false });
  };

  const ruas = useMemo(() => [...new Set((lista ?? []).map((x) => x.rua))].sort((a, b) => a - b), [lista]);
  const niveis = useMemo(() => [...new Set((lista ?? []).map((x) => x.nivel))].sort((a, b) => a - b), [lista]);
  const filtrada = useMemo(() => {
    const t = busca.trim().toUpperCase();
    return (lista ?? []).filter((x) => {
      if (rua && x.rua !== Number(rua)) return false;
      if (nivel && x.nivel !== Number(nivel)) return false;
      if (situacao === 'ocupadas' && !x.codigo) return false;
      if (situacao === 'vazias' && x.codigo) return false;
      if (!t) return true;
      return (x.codigo ?? 'VAZIO').includes(t) || x.descricao.toUpperCase().includes(t) || fmtEnd(x).includes(t);
    });
  }, [lista, busca, rua, nivel, situacao]);

  const total = lista?.length ?? 0;
  const vazias = (lista ?? []).filter((x) => !x.codigo).length;

  return (
    <main className={s.pagina} style={{ maxWidth: 1400 }}>
      <div className={e.cabecalho}>
        <div>
          <h1 className={s.titulo}>Aéreo</h1>
          <p className={s.sub}>
            Endereços de pulmão (nível 1 para cima) e o que está em cada um, pela leitura do WMS que o robô faz de hora em hora
            {galpao && lidoEm ? ` (GP ${galpao} lido em ${quando(lidoEm)})` : ''}. Descrição e estoque vêm da última coleta do SIG2000; dias = saldo do endereço ÷
            média diária de venda.
          </p>
        </div>
      </div>

      <div className={e.abas} role="tablist" aria-label="Galpões">
        <button type="button" role="tab" className={e.aba} aria-selected={galpao === null} onClick={() => trocarGalpao(null)}>
          Galpões
        </button>
        {GALPOES.map((g) => (
          <button key={g} type="button" role="tab" className={e.aba} aria-selected={g === galpao} onClick={() => trocarGalpao(g)}>
            GP {g}
          </button>
        ))}
      </div>

      {galpao === null && <EscolhaGalpao onAbrir={trocarGalpao} />}

      {galpao !== null && (
        <>
          <div className={e.filtros}>
            <label>
              <span className="rotulo">Buscar</span>
              <input value={busca} onChange={(x) => setBusca(x.target.value)} placeholder="Código, descrição ou endereço (02-18-01-02)" aria-label="Buscar" />
            </label>
            <label>
              <span className="rotulo">Rua</span>
              <select value={rua} onChange={(x) => setRua(x.target.value)} aria-label="Rua">
                <option value="">Todas</option>
                {ruas.map((r) => (
                  <option key={r} value={r}>
                    {String(r).padStart(2, '0')}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="rotulo">Nível</span>
              <select value={nivel} onChange={(x) => setNivel(x.target.value)} aria-label="Nível">
                <option value="">Todos</option>
                {niveis.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="rotulo">Situação</span>
              <select value={situacao} onChange={(x) => setSituacao(x.target.value as typeof situacao)} aria-label="Situação">
                <option value="">Todas</option>
                <option value="ocupadas">Ocupadas</option>
                <option value="vazias">Vazias</option>
              </select>
            </label>
            {lista && (
              <span className={e.contagem}>
                {filtrada.length === total ? `${total} linhas` : `${filtrada.length} de ${total} linhas`} · {vazias} endereços vazios
              </span>
            )}
          </div>

          {erro && <div className={p.erro}>{erro}</div>}

          <div className={e.tabelaCaixa}>
            <table className={e.tabela}>
              <thead>
                <tr>
                  <th>Endereço</th>
                  <th>Lado</th>
                  <th>Código</th>
                  <th>Descrição</th>
                  <th data-num>Saldo WMS</th>
                  <th data-num>Empenho</th>
                  <th data-num>Dias</th>
                  <th data-num>Estoque SIG</th>
                  <th aria-label="Ações" />
                </tr>
              </thead>
              <tbody>
                {filtrada.slice(0, 1500).map((x, i) => (
                  <tr key={`${fmtEnd(x)}|${x.codigo ?? ''}|${i}`} data-nova-rua={i > 0 && filtrada[i - 1].rua !== x.rua}>
                    <td className={e.mono}>{fmtEnd(x)}</td>
                    <td>{ladoDaRua(x.predio)}</td>
                    <td className={e.mono}>
                      {x.codigo ?? (
                        <span className={e.selo} data-tipo="disponivel">
                          Vazio
                        </span>
                      )}
                    </td>
                    <td className={e.descricao} title={x.descricao}>
                      {x.descricao}
                    </td>
                    <td data-num>{x.codigo ? `${fmtQtd(x.saldo)}${x.um ? ` ${x.um}` : ''}` : ''}</td>
                    <td data-num>{x.codigo && x.empenho ? fmtQtd(x.empenho) : ''}</td>
                    <td data-num>{x.codigo ? fmtDias(x.dias) : ''}</td>
                    <td data-num>{x.codigo ? fmtQtd(x.estoqueSig) : ''}</td>
                    <td className={e.acoes}>
                      <button className={e.botaoIcone} onClick={() => setVendo(x)} aria-label={`Ver endereço ${fmtEnd(x)} no layout`} title="Ver endereço no layout">
                        <Location size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {lista === null && <div className={e.vazio}>Lendo o aéreo…</div>}
            {lista !== null && total === 0 && <div className={e.vazio}>Nenhum endereço aéreo do GP {galpao} na última leitura do WMS.</div>}
            {lista !== null && total > 0 && filtrada.length === 0 && <div className={e.vazio}>Nenhum endereço com esse filtro.</div>}
            {filtrada.length > 1500 && <div className={e.vazio}>Mostrando 1.500 de {filtrada.length} linhas: use os filtros para ver o resto.</div>}
          </div>
        </>
      )}

      {vendo && galpao && (
        <PopupEndereco
          posicao={{ ...vendo, galpao }}
          descricao={vendo.descricao}
          repetidas={(lista ?? []).filter((y) => y !== vendo && y.codigo && y.codigo === vendo.codigo).map((y) => ({ ...y, galpao }))}
          onFechar={() => setVendo(null)}
        />
      )}
    </main>
  );
}
