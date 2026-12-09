'use client';

import { Add, Checkmark, Close, Edit, Location, Printer, TrashCan } from '@carbon/icons-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import s from '@/components/comum/pagina.module.css';
import p from '@/components/comum/painel.module.css';
import {
  GALPOES,
  fmtDataIso,
  fmtEndereco,
  fmtEnderecoCompleto,
  fmtQtd,
  ladoDaRua,
  normalizarCodigo,
  type Galpao,
  type PosicaoPicking,
  type ProdutoSig,
} from '@/lib/estoque/picking';
import { LAYOUTS, ruasDesenhadas } from '@/lib/estoque/layouts';
import e from './estoque.module.css';
import { PopupEtiqueta } from './EtiquetaRecebimento';
import { MapaGalpao } from './MapaGalpao';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const chaveEnd = (x: PosicaoPicking) => fmtEndereco(x);

/**
 * Picking do Estoque (07/12/2026): as posições de picking de cada galpão (abas GP 85, GP 101 e GP 661), no lugar da
 * aba PICKING das planilhas. Descrição, estoque e último recebimento vêm da última coleta do SIG2000 na lista; ao
 * digitar um código no pop-up, direto do SIG. Operador e administrador criam, editam e apagam posições.
 *
 * Sem galpão escolhido, a tela abre no desenho dos três galpões (aba Galpões): passar o mouse destaca, clicar abre.
 * Em cada posição, "Ver endereço" mostra o desenho do galpão com a rua e o prédio marcados, e "Imprimir etiqueta" (posição
 * com produto) abre o pop-up da etiqueta de recebimento da planilha (08/12/2026).
 */
export function Picking({ galpaoInicial, podeEditar }: { galpaoInicial: Galpao | null; podeEditar: boolean }) {
  const router = useRouter();
  const [galpao, setGalpao] = useState<Galpao | null>(galpaoInicial);
  const [lista, setLista] = useState<PosicaoPicking[] | null>(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [rua, setRua] = useState('');
  const [situacao, setSituacao] = useState<'' | 'ocupadas' | 'disponiveis'>('');
  const [editando, setEditando] = useState<PosicaoPicking | 'nova' | null>(null);
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [vendo, setVendo] = useState<PosicaoPicking | null>(null);
  const [etiqueta, setEtiqueta] = useState<PosicaoPicking | null>(null);

  const carregar = useCallback(async (g: Galpao) => {
    setErro('');
    try {
      const r = await fetch(`/api/estoque/picking?galpao=${g}`, { cache: 'no-store' });
      const j = (await r.json()) as { posicoes?: PosicaoPicking[]; erro?: string };
      if (!r.ok || !j.posicoes) throw new Error(j.erro ?? 'Erro ao ler o endereçamento.');
      setLista(j.posicoes);
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Erro ao ler o endereçamento.');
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
    router.replace(g ? `/estoque/picking?galpao=${g}` : '/estoque/picking', { scroll: false });
  };

  const ruas = useMemo(() => [...new Set((lista ?? []).map((x) => x.rua))].sort((a, b) => a - b), [lista]);
  // Endereços com mais de uma posição (mesmo produto ou produtos diferentes no mesmo lugar).
  const repetidos = useMemo(() => {
    const n = new Map<string, number>();
    for (const x of lista ?? []) n.set(chaveEnd(x), (n.get(chaveEnd(x)) ?? 0) + 1);
    return new Set([...n].filter(([, q]) => q > 1).map(([k]) => k));
  }, [lista]);

  const filtrada = useMemo(() => {
    const t = busca.trim().toUpperCase();
    return (lista ?? []).filter((x) => {
      if (rua && x.rua !== Number(rua)) return false;
      if (situacao === 'ocupadas' && !x.codigo) return false;
      if (situacao === 'disponiveis' && x.codigo) return false;
      if (!t) return true;
      return (
        (x.codigo ?? 'DISPONIVEL').includes(t) ||
        (x.produto?.descricao ?? '').toUpperCase().includes(t) ||
        fmtEndereco(x).includes(t) ||
        fmtEnderecoCompleto(x).includes(t)
      );
    });
  }, [lista, busca, rua, situacao]);

  const apagar = async (x: PosicaoPicking) => {
    const oQue = x.codigo ? `${x.codigo} ${x.produto?.descricao ?? ''}`.trim() : 'posição disponível';
    if (!window.confirm(`Apagar o endereço ${fmtEndereco(x)} (${oQue}) do GP ${x.galpao}? Não dá para desfazer.`)) return;
    setErro('');
    setOcupado(x.id);
    try {
      const r = await fetch(`/api/estoque/picking?id=${x.id}`, { method: 'DELETE' });
      const j = (await r.json()) as { ok?: boolean; erro?: string };
      if (!r.ok || !j.ok) throw new Error(j.erro ?? 'Erro ao apagar.');
      setLista((l) => (l ?? []).filter((y) => y.id !== x.id));
    } catch (y) {
      setErro(y instanceof Error ? y.message : 'Erro ao apagar.');
    } finally {
      setOcupado(null);
    }
  };

  const total = lista?.length ?? 0;
  const disponiveis = (lista ?? []).filter((x) => !x.codigo).length;

  return (
    <main className={s.pagina} style={{ maxWidth: 1400 }}>
      <div className={e.cabecalho}>
        <div>
          <h1 className={s.titulo}>Picking</h1>
          <p className={s.sub}>
            Endereçamento das posições de picking. Descrição, estoque (AMC) e último recebimento vêm do SIG2000: na lista, da coleta mais recente (06:30 e
            19:00); ao digitar um código, na hora.
          </p>
        </div>
        {podeEditar && galpao && (
          <button className={p.botaoPrim} onClick={() => setEditando('nova')}>
            <Add size={16} /> Nova posição
          </button>
        )}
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
              <input value={busca} onChange={(x) => setBusca(x.target.value)} placeholder="Código, descrição ou endereço (01-05-00-01)" aria-label="Buscar" />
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
              <span className="rotulo">Situação</span>
              <select value={situacao} onChange={(x) => setSituacao(x.target.value as typeof situacao)} aria-label="Situação">
                <option value="">Todas</option>
                <option value="ocupadas">Ocupadas</option>
                <option value="disponiveis">Disponíveis</option>
              </select>
            </label>
            {lista && (
              <span className={e.contagem}>
                {filtrada.length === total ? `${total} posições` : `${filtrada.length} de ${total} posições`} · {disponiveis} disponíveis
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
                  <th data-num>Estoque</th>
                  <th>Último recebimento</th>
                  <th aria-label="Ações" />
                </tr>
              </thead>
              <tbody>
                {filtrada.map((x, i) => (
                  <tr key={x.id} data-nova-rua={i > 0 && filtrada[i - 1].rua !== x.rua}>
                    <td className={e.mono} title={`${fmtEnderecoCompleto(x)} · alterado por ${x.usuarioNome || '—'} em ${quando(x.atualizadoEm)}`}>
                      {fmtEndereco(x)}
                      {repetidos.has(chaveEnd(x)) && (
                        <span className={e.selo} data-tipo="repetido" title="Mais de uma posição neste endereço">
                          Repetido
                        </span>
                      )}
                    </td>
                    <td>{ladoDaRua(x.predio)}</td>
                    <td className={e.mono}>
                      {x.codigo ?? (
                        <span className={e.selo} data-tipo="disponivel">
                          Disponível
                        </span>
                      )}
                    </td>
                    <td className={e.descricao} title={x.produto?.descricao}>
                      {x.codigo ? x.produto?.descricao || <span className={e.semDado}>Sem dados na última coleta do SIG</span> : ''}
                    </td>
                    <td data-num>{x.produto ? `${fmtQtd(x.produto.estoque)}${x.produto.unidade ? ` ${x.produto.unidade}` : ''}` : ''}</td>
                    <td>
                      {x.produto?.ultimaEntrada
                        ? `${fmtDataIso(x.produto.ultimaEntrada)}${x.produto.ultimaEntradaQtd !== null ? ` · ${fmtQtd(x.produto.ultimaEntradaQtd)}` : ''}`
                        : ''}
                    </td>
                    <td className={e.acoes}>
                      <button
                        className={e.botaoIcone}
                        onClick={() => setVendo(x)}
                        aria-label={`Ver endereço ${fmtEndereco(x)} no layout`}
                        title="Ver endereço no layout"
                      >
                        <Location size={16} />
                      </button>
                      {x.codigo && (
                        <button className={e.botaoIcone} onClick={() => setEtiqueta(x)} aria-label={`Imprimir etiqueta de ${fmtEndereco(x)}`} title="Imprimir etiqueta de recebimento">
                          <Printer size={16} />
                        </button>
                      )}
                      {podeEditar && (
                        <>
                          <button
                            className={e.botaoIcone}
                            onClick={() => setEditando(x)}
                            disabled={ocupado !== null}
                            aria-label={`Editar ${fmtEndereco(x)}`}
                            title="Editar"
                          >
                            <Edit size={16} />
                          </button>
                          <button
                            className={e.botaoIcone}
                            data-perigo
                            onClick={() => apagar(x)}
                            disabled={ocupado !== null}
                            aria-label={`Apagar ${fmtEndereco(x)}`}
                            title="Apagar"
                          >
                            <TrashCan size={16} />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {lista === null && <div className={e.vazio}>Lendo o endereçamento…</div>}
            {lista !== null && total === 0 && <div className={e.vazio}>Nenhuma posição cadastrada no GP {galpao}.</div>}
            {lista !== null && total > 0 && filtrada.length === 0 && <div className={e.vazio}>Nenhuma posição com esse filtro.</div>}
          </div>
        </>
      )}

      {vendo && (
        <PopupEndereco
          posicao={vendo}
          descricao={vendo.produto?.descricao}
          repetidas={(lista ?? []).filter((y) => y.id !== vendo.id && y.codigo && y.codigo === vendo.codigo)}
          onFechar={() => setVendo(null)}
        />
      )}

      {etiqueta && <PopupEtiqueta posicao={etiqueta} onFechar={() => setEtiqueta(null)} />}

      {editando && galpao && (
        <PopupPosicao
          galpao={galpao}
          posicao={editando === 'nova' ? null : editando}
          onFechar={() => setEditando(null)}
          onSalvou={() => {
            setEditando(null);
            if (galpao) carregar(galpao);
          }}
        />
      )}
    </main>
  );
}

type EstadoProduto = { tipo: 'vazio' } | { tipo: 'lendo' } | { tipo: 'ok'; produto: ProdutoSig; aviso: string } | { tipo: 'erro'; mensagem: string };

/** Pop-up de nova posição ou edição: endereço + código (vazio = disponível), com os dados do SIG ao digitar. */
function PopupPosicao({ galpao, posicao, onFechar, onSalvou }: { galpao: Galpao; posicao: PosicaoPicking | null; onFechar: () => void; onSalvou: () => void }) {
  const [end, setEnd] = useState({
    rua: posicao ? String(posicao.rua) : '',
    predio: posicao ? String(posicao.predio) : '',
    nivel: posicao ? String(posicao.nivel) : '0',
    apto: posicao ? String(posicao.apto) : '',
  });
  const [codigo, setCodigo] = useState(posicao?.codigo ?? '');
  const [prod, setProd] = useState<EstadoProduto>({ tipo: 'vazio' });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const pedido = useRef(0);

  // Busca o produto no SIG meio segundo depois de parar de digitar (cancela respostas atrasadas).
  useEffect(() => {
    const c = normalizarCodigo(codigo);
    const n = ++pedido.current;
    if (!codigo.trim()) return setProd({ tipo: 'vazio' });
    if (!c) return setProd({ tipo: 'erro', mensagem: 'Use o código reduzido do SIG (ex.: 000479-0).' });
    setProd({ tipo: 'lendo' });
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/estoque/produto?codigo=${encodeURIComponent(c)}`, { cache: 'no-store' });
        const j = (await r.json()) as { produto?: ProdutoSig; aviso?: string; erro?: string };
        if (n !== pedido.current) return;
        if (!r.ok || !j.produto) setProd({ tipo: 'erro', mensagem: j.erro ?? 'Erro ao consultar o SIG2000.' });
        else setProd({ tipo: 'ok', produto: j.produto, aviso: j.aviso ?? '' });
      } catch {
        if (n === pedido.current) setProd({ tipo: 'erro', mensagem: 'Erro ao consultar o SIG2000.' });
      }
    }, 500);
    return () => clearTimeout(t);
  }, [codigo]);

  const salvar = async (ev: React.FormEvent, forcar = false) => {
    ev.preventDefault();
    setErro('');
    const num = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v) : NaN);
    const posicaoNova = {
      rua: num(end.rua),
      predio: num(end.predio),
      nivel: num(end.nivel),
      apto: num(end.apto),
      codigo: codigo.trim() ? normalizarCodigo(codigo) : '',
    };
    if ([posicaoNova.rua, posicaoNova.predio, posicaoNova.nivel, posicaoNova.apto].some(Number.isNaN))
      return setErro('Preencha rua, prédio, nível e apartamento com números.');
    if (posicaoNova.codigo === null) return setErro('Código inválido. Use o código reduzido do SIG (ex.: 000479-0).');
    if (codigo.trim() && prod.tipo === 'erro') return setErro(prod.mensagem);
    setSalvando(true);
    try {
      const r = await fetch(posicao ? `/api/estoque/picking?id=${posicao.id}` : '/api/estoque/picking', {
        method: posicao ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ galpao, posicao: posicaoNova, forcar }),
      });
      const j = (await r.json()) as { id?: number; erro?: string };
      if (r.status === 409 && !forcar) {
        setSalvando(false);
        if (window.confirm(`${j.erro} Gravar mesmo assim (o endereço fica com mais de uma posição)?`)) return salvar(ev, true);
        return;
      }
      if (!r.ok || !j.id) throw new Error(j.erro ?? 'Erro ao gravar a posição.');
      onSalvou();
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Erro ao gravar a posição.');
      setSalvando(false);
    }
  };

  const campo = (k: keyof typeof end, rotulo: string) => (
    <label>
      <span className="rotulo">{rotulo}</span>
      <input
        inputMode="numeric"
        value={end[k]}
        onChange={(x) => setEnd((v) => ({ ...v, [k]: x.target.value.replace(/\D/g, '').slice(0, 3) }))}
        aria-label={rotulo}
      />
    </label>
  );

  return (
    <div className={e.modalFundo} onMouseDown={(x) => x.target === x.currentTarget && !salvando && onFechar()}>
      <form className={e.modal} role="dialog" aria-modal="true" aria-labelledby="titulo-posicao" onSubmit={salvar} noValidate>
        <h2 id="titulo-posicao">
          {posicao ? `Editar posição ${fmtEndereco(posicao)}` : 'Nova posição'} · GP {galpao}
        </h2>
        <p>Endereço da posição de picking. Deixe o código em branco para uma posição disponível.</p>
        <div className={e.endereco}>
          {campo('rua', 'Rua')}
          {campo('predio', 'Prédio')}
          {campo('nivel', 'Nível')}
          {campo('apto', 'Apartamento')}
        </div>
        <label className={e.campoCodigo}>
          <span className="rotulo">Código do produto</span>
          <input
            value={codigo}
            onChange={(x) => setCodigo(x.target.value)}
            onBlur={() => {
              const c = normalizarCodigo(codigo);
              if (c) setCodigo(c);
            }}
            placeholder="000479-0"
            aria-label="Código do produto"
            autoFocus={!!posicao}
          />
        </label>
        {prod.tipo === 'lendo' && (
          <div className={e.produto} data-estado="lendo">
            Consultando o SIG2000…
          </div>
        )}
        {prod.tipo === 'erro' && (
          <div className={e.produto} data-estado="erro">
            {prod.mensagem}
          </div>
        )}
        {prod.tipo === 'ok' && (
          <dl className={e.produto}>
            <dt>Descrição</dt>
            <dd>{prod.produto.descricao}</dd>
            <dt>Estoque</dt>
            <dd className={e.mono}>
              {fmtQtd(prod.produto.estoque)} {prod.produto.unidade ?? ''}
            </dd>
            <dt>Último receb.</dt>
            <dd>
              {fmtDataIso(prod.produto.ultimaEntrada)}
              {prod.produto.ultimaEntradaQtd !== null ? ` · ${fmtQtd(prod.produto.ultimaEntradaQtd)}` : ''}
            </dd>
            {prod.aviso && (
              <>
                <dt>Aviso</dt>
                <dd>{prod.aviso}</dd>
              </>
            )}
          </dl>
        )}
        {erro && <div className={p.erro}>{erro}</div>}
        <div className={e.modalAcoes}>
          <button type="button" className={p.botao} onClick={onFechar} disabled={salvando}>
            <Close size={16} /> Cancelar
          </button>
          <button type="submit" className={p.botaoPrim} disabled={salvando || prod.tipo === 'lendo'}>
            <Checkmark size={16} /> {salvando ? 'Gravando…' : 'Gravar'}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Aba Galpões: o desenho dos três galpões. Passar o mouse destaca; clicar abre o galpão. */
/**
 * Entrada da aba Galpões: a ilustração de cada galpão (imagens enviadas pelo setor em 08/12/2026, em
 * public/estoque/galpoes), as três no mesmo formato 4:3 (1600 × 1200) desde 09/12/2026: o desenho foi recortado do
 * fundo original e posto sobre um degradê verde contínuo, igual nas três (sem borda esticada nem desfoque), e só ficou
 * o logo de cima à esquerda. Ao passar o mouse, uma máscara teal cobre o desenho com o número do galpão em fonte grande.
 * O "Ver endereço" continua com o desenho 3D (MapaGalpao), que marca a rua e o prédio.
 */
export function EscolhaGalpao({ onAbrir }: { onAbrir: (g: Galpao) => void }) {
  return (
    <div className={e.galpoes}>
      {GALPOES.map((g) => (
        <button key={g} type="button" className={e.galpaoCartao} onClick={() => onAbrir(g)} aria-label={`Abrir o GP ${g}`}>
          <span className={e.galpaoNome}>GP {g}</span>
          <span className={e.galpaoImagem}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/estoque/galpoes/gp-${g}.webp`} alt={`Layout do galpão ${g}`} />
            <span className={e.galpaoMascara} aria-hidden="true">
              GP {g}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

type EnderecoGalpao = { galpao: Galpao; rua: number; predio: number; nivel: number; apto: number };

/** "Ver endereço": o desenho do galpão com a rua e o prédio da posição marcados (Picking e Aéreo). */
export function PopupEndereco({
  posicao,
  descricao,
  repetidas,
  onFechar,
}: {
  posicao: EnderecoGalpao & { codigo: string | null };
  descricao?: string | null;
  repetidas: EnderecoGalpao[];
  onFechar: () => void;
}) {
  useEffect(() => {
    const tecla = (x: KeyboardEvent) => x.key === 'Escape' && onFechar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onFechar]);
  const l = LAYOUTS[posicao.galpao];
  const desenhada = ruasDesenhadas(l).has(posicao.rua);
  const rua = String(posicao.rua).padStart(2, '0');
  return (
    <div className={e.modalFundo} onMouseDown={(x) => x.target === x.currentTarget && onFechar()}>
      <div className={`${e.modal} ${e.modalMapa}`} role="dialog" aria-modal="true" aria-labelledby="titulo-endereco">
        <h2 id="titulo-endereco">
          {fmtEndereco(posicao)} · GP {posicao.galpao}
        </h2>
        <p>
          Rua {rua} · prédio {posicao.predio} (lado {ladoDaRua(posicao.predio).toLowerCase()}) · nível {posicao.nivel} · apartamento {posicao.apto} ·{' '}
          {posicao.codigo ? `${posicao.codigo} ${descricao ?? ''}`.trim() : 'posição disponível'}
        </p>
        <MapaGalpao galpao={posicao.galpao} destaque={posicao} titulo={`Layout do GP ${posicao.galpao} com a rua ${rua} marcada`} />
        {!desenhada && (
          <div className={e.produto} data-estado="lendo">
            {l.corredores.length
              ? `A rua ${rua} não está no desenho do GP ${posicao.galpao}.`
              : `O desenho do GP ${posicao.galpao} ainda não tem o nome das ruas.`}
          </div>
        )}
        {repetidas.length > 0 && <p>O mesmo produto também está em {repetidas.map((y) => fmtEndereco(y)).join(', ')}.</p>}
        <div className={e.modalAcoes}>
          <button type="button" className={p.botao} onClick={onFechar} autoFocus>
            <Close size={16} /> Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
