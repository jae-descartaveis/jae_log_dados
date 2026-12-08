'use client';

import { Add, Checkmark, Compare, Search } from '@carbon/icons-react';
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

const podeCriar = (x: Divergencia) => x.tipo === 'nao_existe' && (x.situacao === 'aberta' || x.situacao === 'planilha');

/**
 * Divergências do Estoque (08/12/2026): Picking (planilha, a base consolidada) × WMS, os três galpões na mesma lista
 * (filtro opcional por galpão). A comparação só roda no botão "Comparar com o WMS". Cada divergência aberta é
 * decidida: "Planilha certa" (fica para corrigir no WMS) ou "WMS certo" (o Picking é corrigido na hora). "Endereço não
 * existe no WMS" ainda tem "Criar no WMS", que cadastra o endereço lá. Quem decidiu e quando fica registrado.
 */
export function Divergencias({ galpaoInicial, podeEditar }: { galpaoInicial: Galpao | null; podeEditar: boolean }) {
  const router = useRouter();
  const [galpao, setGalpao] = useState<Galpao | null>(galpaoInicial);
  const [lista, setLista] = useState<Divergencia[] | null>(null);
  const [comparacoes, setComparacoes] = useState<Comparacao[]>([]);
  const [comparando, setComparando] = useState('');
  const [criando, setCriando] = useState('');
  const [erro, setErro] = useState('');
  const [situacao, setSituacao] = useState<SituacaoDivergencia>('aberta');
  const [tipo, setTipo] = useState<TipoDivergencia | ''>('');
  const [busca, setBusca] = useState('');
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [escolha, setEscolha] = useState<Record<number, string>>({});

  const carregar = useCallback(async () => {
    setErro('');
    try {
      const r = await fetch('/api/estoque/divergencias', { cache: 'no-store' });
      const j = (await r.json()) as { comparacoes?: Comparacao[]; divergencias?: Divergencia[]; erro?: string };
      if (!r.ok || !j.divergencias) throw new Error(j.erro ?? 'Erro ao ler as divergências.');
      setLista(j.divergencias);
      setComparacoes(j.comparacoes ?? []);
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Erro ao ler as divergências.');
      setLista([]);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const trocarGalpao = (g: Galpao | null) => {
    setGalpao(g);
    router.replace(g ? `/estoque/divergencias?galpao=${g}` : '/estoque/divergencias', { scroll: false });
  };

  /** Compara um galpão por vez (cada um lê o WMS na hora); com "Todos", os três em sequência. */
  const comparar = async () => {
    const alvo = galpao ? [galpao] : [...GALPOES];
    setErro('');
    const falhas: string[] = [];
    for (const g of alvo) {
      setComparando(`GP ${g}${alvo.length > 1 ? ` (${alvo.indexOf(g) + 1} de ${alvo.length})` : ''}`);
      try {
        const r = await fetch(`/api/estoque/divergencias?galpao=${g}`, { method: 'POST' });
        const j = (await r.json()) as { comparacao?: Comparacao; erro?: string };
        if (!r.ok || !j.comparacao) throw new Error(j.erro ?? 'Erro ao comparar.');
      } catch (x) {
        falhas.push(`GP ${g}: ${x instanceof Error ? x.message : 'erro ao comparar'}`);
      }
    }
    setComparando('');
    if (falhas.length) setErro(falhas.join(' · '));
    setSituacao('aberta');
    await carregar();
  };

  /** Cria no cadastro do WMS os endereços das divergências "não existe" (um por vez; nunca altera nem apaga lá). */
  const criarNoWms = async (alvo: Divergencia[]) => {
    if (!alvo.length) return;
    const texto =
      alvo.length === 1
        ? `Criar o endereço GP ${alvo[0].galpao} ${fmtEndereco(alvo[0])} no cadastro do WMS?`
        : `Criar ${alvo.length} endereços no cadastro do WMS (${[...new Set(alvo.map((x) => `GP ${x.galpao}`))].join(', ')})? Eles são criados um por vez; nada é alterado nem apagado no WMS.`;
    if (!window.confirm(texto)) return;
    setErro('');
    const falhas: string[] = [];
    let feitos = 0;
    for (const x of alvo) {
      setCriando(alvo.length > 1 ? `${feitos + falhas.length + 1} de ${alvo.length}` : fmtEndereco(x));
      try {
        const r = await fetch(`/api/estoque/divergencias?id=${x.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ decisao: 'criar_wms' }),
        });
        const j = (await r.json()) as { ok?: boolean; erro?: string };
        if (!r.ok || !j.ok) throw new Error(j.erro ?? 'Erro ao criar no WMS.');
        feitos++;
        setLista((l) =>
          (l ?? []).map((y) => (y.id === x.id ? { ...y, situacao: 'resolvida', acao: 'criado_wms', decididoEm: new Date().toISOString(), decididoPor: 'você' } : y)),
        );
      } catch (y) {
        falhas.push(`GP ${x.galpao} ${fmtEndereco(x)}: ${y instanceof Error ? y.message : 'erro'}`);
        if (falhas.length >= 3 && feitos === 0) break; // o WMS está recusando tudo: para e mostra o motivo
      }
    }
    setCriando('');
    if (falhas.length) setErro(`${feitos} criado(s). Falhou: ${falhas.slice(0, 5).join(' · ')}${falhas.length > 5 ? ` e mais ${falhas.length - 5}` : ''}`);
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

  const doGalpao = useMemo(() => (lista ?? []).filter((x) => !galpao || x.galpao === galpao), [lista, galpao]);
  const daSituacao = useMemo(() => doGalpao.filter((x) => x.situacao === situacao), [doGalpao, situacao]);
  const contaSituacao = useMemo(() => {
    const n: Record<string, number> = {};
    for (const x of doGalpao) n[x.situacao] = (n[x.situacao] ?? 0) + 1;
    return n;
  }, [doGalpao]);
  const contaGalpao = useMemo(() => {
    const n: Record<string, number> = {};
    for (const x of lista ?? []) if (x.situacao === 'aberta') n[x.galpao] = (n[x.galpao] ?? 0) + 1;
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
  const criaveis = useMemo(() => filtrada.filter(podeCriar), [filtrada]);
  const ocupadoGeral = ocupado !== null || !!criando || !!comparando;
  const ultimas = (galpao ? [galpao] : GALPOES).map((g) => ({ g, c: comparacoes.find((c) => c.galpao === g) ?? null }));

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
          <button className={p.botaoPrim} onClick={comparar} disabled={ocupadoGeral || lista === null}>
            <Compare size={16} /> {comparando ? `Comparando ${comparando} (lendo o WMS)…` : galpao ? `Comparar GP ${galpao} com o WMS` : 'Comparar os 3 galpões com o WMS'}
          </button>
        )}
      </div>

      <div className={d.situacoes} role="tablist" aria-label="Galpão">
        <button type="button" role="tab" aria-selected={galpao === null} onClick={() => trocarGalpao(null)}>
          Todos os galpões <span className={d.conta}>{Object.values(contaGalpao).reduce((a, b) => a + b, 0)}</span>
        </button>
        {GALPOES.map((g) => (
          <button key={g} type="button" role="tab" aria-selected={g === galpao} onClick={() => trocarGalpao(g)}>
            GP {g} <span className={d.conta}>{contaGalpao[g] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className={d.ultima}>
        {lista === null
          ? 'Lendo…'
          : ultimas.map(({ g, c }) => (
              <div key={g}>
                <b>GP {g}</b>:{' '}
                {c
                  ? `última comparação ${quando(c.em)}${c.por ? ` por ${c.por}` : ''}. ${c.resumo.abertas} aberta(s), ${c.resumo.aguardandoWms} esperando correção no WMS, ${c.resumo.resolvidas} resolvida(s) no WMS desde a anterior.`
                  : 'nenhuma comparação ainda.'}
              </div>
            ))}
      </div>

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
        {podeEditar && criaveis.length > 0 && (
          <button className={p.botao} onClick={() => criarNoWms(criaveis)} disabled={ocupadoGeral} title="Cadastra no WMS os endereços que existem na planilha e não existem lá (os da lista filtrada)">
            <Add size={16} /> {criando ? `Criando no WMS ${criando}…` : `Criar no WMS os ${criaveis.length} endereço(s) da lista`}
          </button>
        )}
      </div>

      <div className={e.tabelaCaixa}>
        <table className={e.tabela}>
          <thead>
            <tr>
              <th>Galpão</th>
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
                <td className={e.mono}>GP {x.galpao}</td>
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
                        {podeCriar(x) && (
                          <button className={p.botaoPrim} disabled={ocupadoGeral} onClick={() => criarNoWms([x])} title="Cadastra este endereço no WMS">
                            Criar no WMS
                          </button>
                        )}
                        <button className={p.botao} disabled={ocupadoGeral} onClick={() => decidirUma(x, 'planilha')} title="A planilha está certa: fica para corrigir no WMS">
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
                        <button className={p.botao} disabled={ocupadoGeral} onClick={() => decidirUma(x, 'wms')} title={`O WMS está certo: ${EFEITO_WMS[x.tipo]}`}>
                          WMS certo
                        </button>
                      </div>
                    ) : (
                      <span className={e.semDado}>falta decidir</span>
                    )
                  ) : x.situacao === 'planilha' && podeCriar(x) && podeEditar ? (
                    <div className={d.botoes}>
                      <button className={p.botaoPrim} disabled={ocupadoGeral} onClick={() => criarNoWms([x])} title="Cadastra este endereço no WMS">
                        Criar no WMS
                      </button>
                      <span className={d.decidida}>
                        Planilha certa{x.decididoPor && ` · ${x.decididoPor}`}
                      </span>
                    </div>
                  ) : (
                    <span className={d.decidida}>
                      {(x.situacao !== 'resolvida' || x.acao === 'criado_wms') && <Checkmark size={14} />}
                      {x.situacao === 'planilha' && 'Planilha certa'}
                      {x.situacao === 'wms' && `WMS certo${x.wmsEscolhido ? ` (${x.wmsEscolhido})` : ''}`}
                      {x.situacao === 'resolvida' && (x.acao === 'criado_wms' ? 'Criado no WMS' : 'Sumiu numa comparação')}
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
          <div className={e.vazio}>{ultimas.some((u) => u.c) ? 'Nenhuma divergência nesta situação.' : 'Clique em Comparar para confrontar o Picking com o WMS.'}</div>
        )}
      </div>
    </main>
  );
}
