'use client';

import { Checkmark, Compare, Search } from '@carbon/icons-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import s from '@/components/comum/pagina.module.css';
import p from '@/components/comum/painel.module.css';
import { EFEITO_WMS, NOME_SITUACAO, NOME_TIPO, TIPOS, type Comparacao, type Divergencia, type SituacaoDivergencia, type TipoDivergencia } from '@/lib/estoque/divergencias';
import { GALPOES, fmtEndereco, fmtQtd, type Galpao } from '@/lib/estoque/picking';
import d from './divergencias.module.css';
import e from './estoque.module.css';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const SITUACOES: SituacaoDivergencia[] = ['aberta', 'planilha', 'wms', 'resolvida'];
const PRECISA_CODIGO: TipoDivergencia[] = ['produto_diferente', 'disponivel_ocupado', 'so_wms'];

/**
 * Divergências do Estoque (08/12/2026): Picking (planilha, a base consolidada) × WMS. A comparação só roda no botão
 * "Comparar com o WMS". Cada divergência aberta é decidida: "Planilha certa" (fica para corrigir no WMS) ou "WMS
 * certo" (o Picking é corrigido na hora). Quem decidiu e quando fica registrado.
 */
export function Divergencias({ galpaoInicial, podeEditar }: { galpaoInicial: Galpao; podeEditar: boolean }) {
  const router = useRouter();
  const [galpao, setGalpao] = useState<Galpao>(galpaoInicial);
  const [lista, setLista] = useState<Divergencia[] | null>(null);
  const [comparacao, setComparacao] = useState<Comparacao | null>(null);
  const [comparando, setComparando] = useState(false);
  const [erro, setErro] = useState('');
  const [situacao, setSituacao] = useState<SituacaoDivergencia>('aberta');
  const [tipo, setTipo] = useState<TipoDivergencia | ''>('');
  const [busca, setBusca] = useState('');
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [escolha, setEscolha] = useState<Record<number, string>>({});

  const carregar = useCallback(async (g: Galpao) => {
    setErro('');
    try {
      const r = await fetch(`/api/estoque/divergencias?galpao=${g}`, { cache: 'no-store' });
      const j = (await r.json()) as { comparacao?: Comparacao | null; divergencias?: Divergencia[]; erro?: string };
      if (!r.ok || !j.divergencias) throw new Error(j.erro ?? 'Erro ao ler as divergências.');
      setLista(j.divergencias);
      setComparacao(j.comparacao ?? null);
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Erro ao ler as divergências.');
      setLista([]);
    }
  }, []);

  useEffect(() => {
    setLista(null);
    setComparacao(null);
    carregar(galpao);
  }, [galpao, carregar]);

  const trocarGalpao = (g: Galpao) => {
    setGalpao(g);
    router.replace(`/estoque/divergencias?galpao=${g}`, { scroll: false });
  };

  const comparar = async () => {
    setComparando(true);
    setErro('');
    try {
      const r = await fetch(`/api/estoque/divergencias?galpao=${galpao}`, { method: 'POST' });
      const j = (await r.json()) as { comparacao?: Comparacao; erro?: string };
      if (!r.ok || !j.comparacao) throw new Error(j.erro ?? 'Erro ao comparar.');
      setSituacao('aberta');
      await carregar(galpao);
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Erro ao comparar.');
    } finally {
      setComparando(false);
    }
  };

  const decidirUma = async (x: Divergencia, decisao: 'planilha' | 'wms') => {
    const codigo = escolha[x.id] ?? x.wms[0]?.codigo ?? null;
    if (decisao === 'wms' && !window.confirm(`WMS certo em ${fmtEndereco(x)}: ${EFEITO_WMS[x.tipo]}${PRECISA_CODIGO.includes(x.tipo) && codigo ? ` (${codigo})` : ''}. Continuar?`)) return;
    setOcupado(x.id);
    setErro('');
    try {
      const r = await fetch(`/api/estoque/divergencias?id=${x.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decisao, codigo }),
      });
      const j = (await r.json()) as { ok?: boolean; erro?: string };
      if (!r.ok || !j.ok) throw new Error(j.erro ?? 'Erro ao gravar a decisão.');
      setLista((l) =>
        (l ?? []).map((y) => (y.id === x.id ? { ...y, situacao: decisao, decididoEm: new Date().toISOString(), decididoPor: 'você', wmsEscolhido: decisao === 'wms' ? codigo : null } : y)),
      );
    } catch (y) {
      setErro(y instanceof Error ? y.message : 'Erro ao gravar a decisão.');
    } finally {
      setOcupado(null);
    }
  };

  const daSituacao = useMemo(() => (lista ?? []).filter((x) => x.situacao === situacao), [lista, situacao]);
  const contaSituacao = useMemo(() => {
    const n: Record<string, number> = {};
    for (const x of lista ?? []) n[x.situacao] = (n[x.situacao] ?? 0) + 1;
    return n;
  }, [lista]);
  const contaTipo = useMemo(() => {
    const n: Record<string, number> = {};
    for (const x of daSituacao) n[x.tipo] = (n[x.tipo] ?? 0) + 1;
    return n;
  }, [daSituacao]);
  const filtrada = useMemo(() => {
    const t = busca.trim().toUpperCase();
    return daSituacao.filter((x) => {
      if (tipo && x.tipo !== tipo) return false;
      if (!t) return true;
      return (
        fmtEndereco(x).includes(t) ||
        (x.planilhaCodigo ?? '').includes(t) ||
        (x.planilhaDescricao ?? '').toUpperCase().includes(t) ||
        x.wms.some((w) => w.codigo.includes(t) || w.descricao.toUpperCase().includes(t))
      );
    });
  }, [daSituacao, tipo, busca]);

  return (
    <main className={s.pagina} style={{ maxWidth: 1500 }}>
      <div className={e.cabecalho}>
        <div>
          <h1 className={s.titulo}>Divergências</h1>
          <p className={s.sub}>
            Picking (planilha, a base consolidada) × WMS. A comparação só roda quando alguém clica em Comparar; ela lê o WMS na hora.
          </p>
        </div>
        {podeEditar && (
          <button className={p.botaoPrim} onClick={comparar} disabled={comparando || lista === null}>
            <Compare size={16} /> {comparando ? 'Comparando (lendo o WMS)…' : `Comparar GP ${galpao} com o WMS`}
          </button>
        )}
      </div>

      <div className={e.abas} role="tablist" aria-label="Galpões">
        {GALPOES.map((g) => (
          <button key={g} type="button" role="tab" className={e.aba} aria-selected={g === galpao} onClick={() => trocarGalpao(g)}>
            GP {g}
          </button>
        ))}
      </div>

      <p className={d.ultima}>
        {comparacao
          ? `Última comparação: ${quando(comparacao.em)}${comparacao.por ? ` por ${comparacao.por}` : ''}. ${comparacao.resumo.abertas} aberta(s), ${comparacao.resumo.aguardandoWms} esperando correção no WMS, ${comparacao.resumo.resolvidas} resolvida(s) no WMS desde a anterior.`
          : lista === null
            ? 'Lendo…'
            : `Nenhuma comparação no GP ${galpao} ainda.`}
      </p>

      {erro && <div className={p.erro}>{erro}</div>}

      <div className={d.situacoes} role="tablist" aria-label="Situação">
        {SITUACOES.map((x) => (
          <button
            key={x}
            type="button"
            role="tab"
            aria-selected={situacao === x}
            onClick={() => {
              setSituacao(x);
              setTipo('');
            }}
          >
            {NOME_SITUACAO[x]} <span className={d.conta}>{contaSituacao[x] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className={e.filtros}>
        <label>
          <span className="rotulo">Tipo</span>
          <select value={tipo} onChange={(x) => setTipo(x.target.value as TipoDivergencia | '')} aria-label="Tipo">
            <option value="">Todos ({daSituacao.length})</option>
            {TIPOS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome} ({contaTipo[t.id] ?? 0})
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="rotulo">Buscar</span>
          <span className={d.busca}>
            <Search size={16} />
            <input value={busca} onChange={(x) => setBusca(x.target.value)} placeholder="Código, descrição ou endereço (01-05-00-01)" aria-label="Buscar" />
          </span>
        </label>
        <span className={e.contagem}>{filtrada.length} divergência(s)</span>
      </div>

      <div className={e.tabelaCaixa}>
        <table className={e.tabela}>
          <thead>
            <tr>
              <th>Tipo</th>
              <th>Endereço</th>
              <th>Planilha (Picking)</th>
              <th>WMS</th>
              <th>{situacao === 'aberta' ? 'Qual está certo?' : 'Decisão'}</th>
            </tr>
          </thead>
          <tbody>
            {filtrada.map((x) => (
              <tr key={x.id}>
                <td>
                  <span className={d.tipo} data-tipo={x.tipo} title={TIPOS.find((t) => t.id === x.tipo)?.explica}>
                    {NOME_TIPO[x.tipo]}
                  </span>
                </td>
                <td className={e.mono}>{fmtEndereco(x)}</td>
                <td className={d.produto}>
                  {x.tipo === 'so_wms' ? (
                    <span className={e.semDado}>sem posição na planilha</span>
                  ) : x.planilhaCodigo ? (
                    <>
                      <span className={e.mono}>{x.planilhaCodigo}</span> {x.planilhaDescricao ?? ''}
                    </>
                  ) : (
                    <span className={e.semDado}>DISPONÍVEL</span>
                  )}
                </td>
                <td className={d.produto}>
                  {x.tipo === 'nao_existe' ? (
                    <span className={e.semDado}>endereço não cadastrado</span>
                  ) : x.wms.length === 0 ? (
                    <span className={e.semDado}>vazio</span>
                  ) : (
                    x.wms.map((w) => (
                      <div key={w.codigo} title={w.descricao}>
                        <span className={e.mono}>{w.codigo}</span> {w.descricao} · {fmtQtd(w.saldo)} {w.um}
                      </div>
                    ))
                  )}
                </td>
                <td className={d.acoes}>
                  {x.situacao === 'aberta' ? (
                    podeEditar ? (
                      <div className={d.botoes}>
                        <button className={p.botao} disabled={ocupado !== null} onClick={() => decidirUma(x, 'planilha')} title="A planilha está certa: fica para corrigir no WMS">
                          Planilha certa
                        </button>
                        {PRECISA_CODIGO.includes(x.tipo) && x.wms.length > 1 && (
                          <select value={escolha[x.id] ?? x.wms[0].codigo} onChange={(ev) => setEscolha((c) => ({ ...c, [x.id]: ev.target.value }))} aria-label="Produto do WMS">
                            {x.wms.map((w) => (
                              <option key={w.codigo} value={w.codigo}>
                                {w.codigo}
                              </option>
                            ))}
                          </select>
                        )}
                        <button className={p.botao} disabled={ocupado !== null} onClick={() => decidirUma(x, 'wms')} title={`O WMS está certo: ${EFEITO_WMS[x.tipo]}`}>
                          WMS certo
                        </button>
                      </div>
                    ) : (
                      <span className={e.semDado}>falta decidir</span>
                    )
                  ) : (
                    <span className={d.decidida}>
                      {x.situacao !== 'resolvida' && <Checkmark size={14} />}
                      {x.situacao === 'planilha' && 'Planilha certa'}
                      {x.situacao === 'wms' && `WMS certo${x.wmsEscolhido ? ` (${x.wmsEscolhido})` : ''}`}
                      {x.situacao === 'resolvida' && 'Sumiu numa comparação'}
                      {x.decididoPor && ` · ${x.decididoPor}`}
                      {x.decididoEm && ` · ${quando(x.decididoEm)}`}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {lista === null && <div className={e.vazio}>Lendo as divergências…</div>}
        {lista !== null && filtrada.length === 0 && (
          <div className={e.vazio}>{comparacao ? 'Nenhuma divergência nesta situação.' : 'Clique em Comparar para confrontar o Picking com o WMS.'}</div>
        )}
      </div>
    </main>
  );
}
