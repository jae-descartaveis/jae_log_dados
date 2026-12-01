'use client';

import { ArrowDown, ArrowUp, CheckmarkFilled, ChevronDown, ChevronUp, Information, WarningAlt } from '@carbon/icons-react';
import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import type { Semaforo } from '@/lib/monitoramento/regras/indicadores';
import { fmtNum } from '@/lib/monitoramento/dados/agregacoes';
import s from './dashboard.module.css';

export const COR_SEMAFORO: Record<Semaforo, { cor: string; bg: string }> = {
  VERDE: { cor: 'var(--verde)', bg: 'var(--verde-bg)' },
  AMARELO: { cor: 'var(--amarelo)', bg: 'var(--amarelo-bg)' },
  VERMELHO: { cor: 'var(--vermelho)', bg: 'var(--vermelho-bg)' },
};

/**
 * Balão de ajuda "?": abre só ao passar o mouse (ou focar pelo teclado).
 * Não aparece no relatório PDF (regra em dashboard.module.css: [data-relatorio] e @media print).
 */
export function Ajuda({ texto, canto }: { texto: string; /** No canto inferior direito do quadro (KPIs). */ canto?: boolean }) {
  return (
    <span className={`${s.ajuda} ${canto ? s.ajudaCanto : ''}`} tabIndex={0} aria-label={texto}>
      ?<span className={s.ajudaTexto} role="tooltip">{texto}</span>
    </span>
  );
}

export function Kpis({ children }: { children: React.ReactNode }) {
  return <div className={s.kpis}>{children}</div>;
}

/**
 * Quadro de indicador.
 * - `semaforo`: faixa colorida no topo do quadro.
 * - `eficiencia`: o próprio valor é escrito na cor do semáforo (todo dado de pontualidade & entrega).
 * - `de`: total ao lado, menor e sem destaque ("158 de 162").
 */
export function Kpi(props: {
  rotulo: string;
  valor: React.ReactNode;
  contexto?: React.ReactNode;
  semaforo?: Semaforo | null;
  eficiencia?: boolean;
  de?: React.ReactNode;
  /** Barra fina dividida (ex.: em aberto × canceladas × entregues), com legenda curta. */
  partes?: { rotulo: string; valor: number; cor: string }[];
  menor?: boolean;
  /** Cor do valor (ex.: entrada em verde, custo em vermelho). */
  cor?: string;
  /** Mesmo tamanho de fonte em todos os quadros (sem reduzir valor longo): facilita comparar os números (Resumo). */
  uniforme?: boolean;
  /** Texto do balão "?" ao lado do rótulo (só na tela). */
  ajuda?: string;
}) {
  const faixa = props.semaforo ? COR_SEMAFORO[props.semaforo].cor : undefined;
  const corValor = props.cor ?? (props.eficiencia && faixa ? faixa : undefined);
  return (
    <div className={s.kpi} style={faixa ? { borderTopColor: faixa } : undefined}>
      <div className="rotulo">{props.rotulo}</div>
      {props.ajuda && <Ajuda texto={props.ajuda} canto />}
      <div
        className={`${s.kpiValor} ${props.menor ? s.kpiValorMenor : ''} ${props.uniforme ? s.kpiValorUniforme : ''}`}
        data-longo={props.uniforme ? undefined : tamanhoKpi(props.valor, props.de)}
        title={typeof props.valor === 'string' ? props.valor : undefined}
        style={corValor ? { color: corValor } : undefined}
      >
        {props.valor}
        {props.de !== undefined && <span className={s.kpiDe}> de {props.de}</span>}
      </div>
      {props.partes && <BarraPartes partes={props.partes} />}
      {props.contexto && <div className={s.kpiCtx}>{props.contexto}</div>}
    </div>
  );
}

/** Valores longos (ex.: "R$ 7.230.512,90" ou "1.234 de 1.300") ganham fonte menor para caber no quadro. */
function tamanhoKpi(valor: React.ReactNode, de?: React.ReactNode): 'medio' | 'grande' | undefined {
  const t = (typeof valor === 'string' || typeof valor === 'number' ? String(valor) : '') + (de !== undefined ? ` de ${String(de)}` : '');
  return t.length > 14 ? 'grande' : t.length > 9 ? 'medio' : undefined;
}

export function Painel(props: { titulo: string; sub?: React.ReactNode; acao?: React.ReactNode; ajuda?: string; children: React.ReactNode }) {
  return (
    <section className={s.painel}>
      <div className={s.painelCab}>
        <div>
          <h2 className="rotulo">
            {props.titulo}
            {props.ajuda && <Ajuda texto={props.ajuda} />}
          </h2>
          {props.sub && <div className={s.painelSub}>{props.sub}</div>}
        </div>
        {props.acao}
      </div>
      {props.children}
    </section>
  );
}

export function Sinal({ semaforo }: { semaforo: Semaforo | null }) {
  if (!semaforo) return <span>—</span>;
  return (
    <span className={s.sinal} style={{ color: COR_SEMAFORO[semaforo].cor }}>
      {semaforo}
    </span>
  );
}

/** Barras horizontais simples (ranking). Cor padrão: teal-700. */
/**
 * Ranking em barras com ordenação (crescente/decrescente) e lista expansível.
 * Mostra `inicial` itens; "Ver todos" expande. No PDF (impressao) mostra todos.
 */
export function Ranking(props: {
  titulo: string;
  sub?: React.ReactNode;
  ajuda?: string;
  dados: [string, number][];
  formatar?: (n: number) => string;
  cor?: (v: number) => string;
  min?: number;
  max?: number;
  ordemPadrao?: 'asc' | 'desc';
  inicial?: number;
  rotuloLargo?: boolean;
  impressao?: boolean;
  /** Texto curto depois do valor (ex.: ocorrências e pedidos da rota), para dar contexto à %. */
  extra?: (rotulo: string) => string;
  /** Na tela: clicar no rótulo abre, abaixo da barra, este conteúdo (ex.: rotas feitas, gráfico de pontualidade & entrega). */
  expandir?: (rotulo: string) => React.ReactNode;
  /** Controle extra no cabeçalho, antes da ordenação (ex.: caixa de seleção de filtro). Só na tela. */
  controle?: React.ReactNode;
}) {
  const [ordem, setOrdem] = useState(props.ordemPadrao ?? 'desc');
  const [aberto, setAberto] = useState(false);
  const inicial = props.inicial ?? 12;
  const ordenados = [...props.dados].sort((a, b) => (ordem === 'asc' ? a[1] - b[1] : b[1] - a[1]) || a[0].localeCompare(b[0], 'pt-BR'));
  const visiveis = props.impressao || aberto ? ordenados : ordenados.slice(0, inicial);
  const max = props.max ?? Math.max(...props.dados.map((d) => d[1]), 1);
  return (
    <Painel
      titulo={props.titulo}
      sub={props.sub}
      ajuda={props.ajuda}
      acao={
        !props.impressao && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' }}>
          {props.controle}
          <div className={s.ordem} role="group" aria-label="Ordenar">
            <button aria-pressed={ordem === 'desc'} onClick={() => setOrdem('desc')} title="Do maior para o menor">
              <ArrowDown size={16} /> Maior
            </button>
            <button aria-pressed={ordem === 'asc'} onClick={() => setOrdem('asc')} title="Do menor para o maior">
              <ArrowUp size={16} /> Menor
            </button>
          </div>
          </div>
        )
      }
    >
      <Barras dados={visiveis} formatar={props.formatar} cor={props.cor} min={props.min} max={max} rotuloLargo={props.rotuloLargo} extra={props.extra} expandir={props.impressao ? undefined : props.expandir} />
      {!props.impressao && ordenados.length > inicial && (
        <button className={s.expandir} onClick={() => setAberto(!aberto)}>
          {aberto ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          {aberto ? 'Recolher' : `Ver todos (${ordenados.length})`}
        </button>
      )}
    </Painel>
  );
}

/** `min` define onde a barra começa (ex.: 80 para pontualidade & entrega, deixando visíveis diferenças de poucos pontos). */
export function Barras(props: {
  dados: [string, number][];
  formatar?: (n: number) => string;
  cor?: (v: number) => string;
  max?: number;
  min?: number;
  rotuloLargo?: boolean;
  extra?: (rotulo: string) => string;
  expandir?: (rotulo: string) => React.ReactNode;
  /** Mostra só as primeiras N linhas; o resto fica no "Ver todos". */
  inicial?: number;
  impressao?: boolean;
}) {
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [todos, setTodos] = useState(false);
  if (!props.dados.length) return <div className={s.vazio}>Sem dados no filtro atual.</div>;
  const alternar = (k: string) =>
    setAbertos((a) => {
      const n = new Set(a);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const min = props.min ?? 0;
  const max = (props.max ?? Math.max(...props.dados.map((d) => d[1]), 1)) - min;
  const f = props.formatar ?? fmtNum;
  const corta = !props.impressao && props.inicial !== undefined && props.dados.length > props.inicial;
  const linhas = corta && !todos ? props.dados.slice(0, props.inicial) : props.dados;
  return (
    <>
    <div data-quebra style={larguraValores(props.dados.map(([, v]) => f(v)), '', props.extra ? props.dados.map(([r]) => props.extra!(r)) : undefined)}>
      {linhas.map(([rotulo, v]) => (
        <Fragment key={rotulo}>
        <div className={`${s.barra} ${props.rotuloLargo ? s.barraLarga : ''} ${props.extra ? s.barraComExtra : ''}`}>
          {props.expandir ? (
            <button type="button" className={s.barraRotuloBotao} onClick={() => alternar(rotulo)} aria-expanded={abertos.has(rotulo)} title={`${rotulo} · clique para abrir`}>
              {abertos.has(rotulo) ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              <span>{rotulo}</span>
            </button>
          ) : (
            <span className={s.barraRotulo} title={rotulo}>{rotulo}</span>
          )}
          <span className={s.barraTrilho}>
            <span className={s.barraPreench} style={{ display: 'block', width: `${Math.min(100, Math.max(0, ((v - min) / (max || 1)) * 100))}%`, background: props.cor?.(v) ?? 'var(--teal-700)' }} />
          </span>
          <span className={s.barraValor}>{f(v)}</span>
          {props.extra && <span className={s.barraExtra}>{props.extra(rotulo)}</span>}
        </div>
        {props.expandir && abertos.has(rotulo) && <div className={s.barraExpandida}>{props.expandir(rotulo)}</div>}
        </Fragment>
      ))}
    </div>
    {corta && (
      <button className={s.expandir} onClick={() => setTodos(!todos)}>
        {todos ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        {todos ? 'Recolher' : `Ver todos (${props.dados.length})`}
      </button>
    )}
    </>
  );
}

/**
 * Largura da coluna de valor das barras, pelo texto mais longo (valores e cabeçalho). Todas as linhas do gráfico usam
 * a mesma largura, então as barras continuam alinhadas, e nenhum valor (ex.: "R$ 12.345,67") passa da caixa.
 */
export function larguraValores(valores: string[], cabecalho = '', extra?: string[]): React.CSSProperties {
  // ch = largura do "0" na fonte da linha; o valor usa fonte mono (mais larga) e o cabeçalho, maiúsculas espaçadas.
  const ch = Math.ceil(Math.max(3, ...valores.map((v) => v.length * 1.25), cabecalho.length * 1.35)) + 1;
  const e = extra?.length ? Math.max(...extra.map((v) => v.length)) + 1 : 0;
  return { ['--valor' as string]: `${ch}ch`, ...(e ? { ['--extra' as string]: `${e}ch` } : {}) };
}

export type TipoAlerta = 'erro' | 'aviso' | 'ok' | 'info';
const ALERTA: Record<TipoAlerta, { cor: string; bg: string; Icone: typeof WarningAlt }> = {
  erro: { cor: 'var(--vermelho)', bg: 'var(--vermelho-bg)', Icone: WarningAlt },
  aviso: { cor: 'var(--amarelo)', bg: 'var(--amarelo-bg)', Icone: WarningAlt },
  ok: { cor: 'var(--verde)', bg: 'var(--verde-bg)', Icone: CheckmarkFilled },
  info: { cor: 'var(--teal-700)', bg: 'var(--teal-50)', Icone: Information },
};

export function Alerta({ tipo, children }: { tipo: TipoAlerta; children: React.ReactNode }) {
  const a = ALERTA[tipo];
  return (
    <div className={s.alerta} style={{ borderLeftColor: a.cor, background: a.bg }}>
      <a.Icone size={16} style={{ color: a.cor, flexShrink: 0, marginTop: 1 }} />
      <span>{children}</span>
    </div>
  );
}

/**
 * Bloco de alerta estruturado: título, número em destaque e linhas "rótulo | valor".
 * Substitui as frases longas dos alertas antigos.
 */
export function BlocoAlerta(props: { tipo: TipoAlerta; titulo: string; destaque?: React.ReactNode; children?: React.ReactNode }) {
  const a = ALERTA[props.tipo];
  return (
    <section className={s.blocoAlerta} style={{ borderLeftColor: a.cor }}>
      <header className={s.blocoAlertaCab} style={{ background: a.bg }}>
        <a.Icone size={16} style={{ color: a.cor, flexShrink: 0 }} />
        <span className={s.blocoAlertaTitulo}>{props.titulo}</span>
        {props.destaque !== undefined && (
          <span className={s.blocoAlertaDestaque} style={{ color: a.cor }}>
            {props.destaque}
          </span>
        )}
      </header>
      {props.children && <div className={s.blocoAlertaCorpo}>{props.children}</div>}
    </section>
  );
}

/** Linhas "rótulo | valor" dentro de um BlocoAlerta. */
export function LinhasAlerta({ linhas }: { linhas: [React.ReactNode, React.ReactNode][] }) {
  return (
    <dl className={s.linhasAlerta}>
      {linhas.map(([r, v], i) => (
        <div key={i}>
          <dt>{r}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Ranking com a barra dividida em partes (ex.: reentregas + cancelamentos), com legenda
 * e cabeçalho de colunas. Na tela: ordenação e "Ver todos". No PDF (impressao): só as
 * linhas com valor, e uma última linha avisando quantas ficaram sem ocorrência.
 */
export function RankingEmpilhado(props: {
  titulo: string;
  sub?: React.ReactNode;
  cabecalho: [string, string];
  series: { nome: string; cor: string }[];
  dados: { rotulo: string; partes: number[]; chave?: string }[];
  inicial?: number;
  ajuda?: string;
  /**
   * Com ordenarPorSerie: ao escolher uma série para ordenar, as barras e o valor passam a
   * mostrar SÓ aquela série (ex.: "Cancelamentos" tira as reentregas). "Total" volta tudo.
   */
  ordenarFiltra?: boolean;
  /** Na tela: clicar no rótulo abre, abaixo da barra, este conteúdo. `serie` = série em foco (-1 = todas). */
  expandir?: (item: { rotulo: string; partes: number[]; chave?: string }, serie: number) => React.ReactNode;
  impressao?: boolean;
  textoZerados?: (n: number) => string;
  /** Rótulos curtos das séries para o filtro "Ambos / X / Y" (na tela). Sem isso, não há filtro. */
  filtroSeries?: string[];
  /** Rótulos curtos das séries para ordenar por elas ("Ordenar por: Total / X / Y"). Sem isso, ordena só pelo total. */
  ordenarPorSerie?: string[];
  /** Rótulo do botão que mostra todas as séries no filtro (padrão "Ambos"). */
  rotuloTodas?: string;
  /**
   * Na tela, lado a lado com outro quadro: mostra quantas linhas couberem (inteiras) na altura que o vizinho define,
   * em vez de um número fixo; o resto fica no "Ver todos".
   */
  preencherAltura?: boolean;
  /** 4ª coluna de texto (ex.: setor responsável do motivo), com o título em `cabecalhoExtra`. */
  extra?: (item: { rotulo: string; partes: number[]; chave?: string }) => string;
  cabecalhoExtra?: string;
}) {
  const [ordem, setOrdem] = useState<'asc' | 'desc'>('desc');
  const [aberto, setAberto] = useState(false);
  // -1 = todas as séries (padrão); senão, só a série escolhida.
  const [serie, setSerie] = useState(-1);
  // Critério de ordenação: -1 = total; senão, a série de índice escolhido.
  const [criterio, setCriterio] = useState(-1);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const alternar = (k: string) =>
    setAbertos((a) => {
      const n = new Set(a);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const sel = props.impressao ? -1 : props.ordenarFiltra ? criterio : serie;
  const dados = sel < 0 ? props.dados : props.dados.map((x) => ({ ...x, partes: x.partes.map((p, i) => (i === sel ? p : 0)) }));
  const total = (x: { partes: number[] }) => x.partes.reduce((a, b) => a + b, 0);
  const chaveOrdem = (x: { partes: number[] }) => (criterio < 0 || props.impressao ? total(x) : x.partes[criterio] ?? 0);
  const ordenados = [...dados].sort(
    (a, b) => (ordem === 'asc' ? chaveOrdem(a) - chaveOrdem(b) : chaveOrdem(b) - chaveOrdem(a)) || total(b) - total(a) || a.rotulo.localeCompare(b.rotulo, 'pt-BR'),
  );
  const comValor = ordenados.filter((x) => total(x) > 0);
  const inicial = props.inicial ?? 12;
  const preenche = !!props.preencherAltura && !props.impressao && !aberto;
  const visiveis = props.impressao ? comValor : aberto || preenche ? ordenados : ordenados.slice(0, inicial);
  // Modo "preencher": esconde as linhas que não cabem inteiras na altura disponível e conta quantas ficaram de fora.
  const lista = useRef<HTMLDivElement>(null);
  const [ocultos, setOcultos] = useState(0);
  useLayoutEffect(() => {
    const el = lista.current;
    if (!preenche || !el) return;
    const medir = () => {
      let n = 0;
      for (const linha of el.querySelectorAll<HTMLElement>('[data-linha]')) {
        const cabe = linha.offsetTop - el.offsetTop + linha.offsetHeight <= el.clientHeight + 1;
        linha.style.visibility = cabe ? '' : 'hidden';
        if (!cabe) n++;
      }
      setOcultos(n);
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => {
      ro.disconnect();
      for (const linha of el.querySelectorAll<HTMLElement>('[data-linha]')) linha.style.visibility = '';
    };
  }, [preenche, visiveis.length, ordem, criterio, serie]);
  const zerados = ordenados.length - comValor.length;
  const max = Math.max(1, ...dados.map(total));

  return (
    <Painel
      titulo={props.titulo}
      sub={props.sub}
      ajuda={props.ajuda}
      acao={
        !props.impressao && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {props.ordenarPorSerie && (
              <div className={s.ordem} role="group" aria-label="Ordenar por">
                <button aria-pressed={criterio === -1} onClick={() => setCriterio(-1)} title="Ordenar pelo total">
                  Total
                </button>
                {props.ordenarPorSerie.map((rotulo, i) => (
                  <button key={rotulo} aria-pressed={criterio === i} onClick={() => setCriterio(i)} title={`Ordenar por ${rotulo.toLowerCase()}`}>
                    <i style={{ width: 10, height: 10, display: 'inline-block', background: props.series[i].cor }} /> {rotulo}
                  </button>
                ))}
              </div>
            )}
            <div className={s.ordem} role="group" aria-label="Ordenar">
              <button aria-pressed={ordem === 'desc'} onClick={() => setOrdem('desc')} title="Do maior para o menor">
                <ArrowDown size={16} /> Maior
              </button>
              <button aria-pressed={ordem === 'asc'} onClick={() => setOrdem('asc')} title="Do menor para o maior">
                <ArrowUp size={16} /> Menor
              </button>
            </div>
          </div>
        )
      }
    >
      {props.filtroSeries && !props.impressao && (
        <div className={s.ordem} role="group" aria-label="Mostrar" style={{ marginBottom: 8, width: 'fit-content' }}>
          <button aria-pressed={serie === -1} onClick={() => setSerie(-1)}>
            {props.rotuloTodas ?? 'Ambos'}
          </button>
          {props.filtroSeries.map((rotulo, i) => (
            <button key={rotulo} aria-pressed={serie === i} onClick={() => setSerie(i)}>
              <i style={{ width: 10, height: 10, display: 'inline-block', background: props.series[i].cor }} /> {rotulo}
            </button>
          ))}
        </div>
      )}
      <div data-quebra style={larguraValores(dados.map((x) => fmtNum(total(x))), props.cabecalho[1], props.extra ? [...dados.map(props.extra), props.cabecalhoExtra ?? ''] : undefined)}>
      <div className={s.legenda}>
        {props.series.map((x, i) => (
          <span key={x.nome} style={sel >= 0 && sel !== i ? { opacity: 0.35 } : undefined}>
            <i style={{ background: x.cor }} /> {x.nome}
          </span>
        ))}
      </div>
      <div className={`${s.barra} ${s.barraLarga} ${props.extra ? s.barraComExtra : ''} ${s.barraCab}`}>
        <span>{props.cabecalho[0]}</span>
        <span />
        <span className={s.barraValor}>{props.cabecalho[1]}</span>
        {props.extra && <span className={s.barraExtra}>{props.cabecalhoExtra}</span>}
      </div>
      {visiveis.length === 0 && <div className={s.vazio}>Sem ocorrências no filtro atual.</div>}
      <div ref={lista} className={preenche ? s.preenche : undefined}>
      {visiveis.map((x) => {
        const k = x.chave ?? x.rotulo;
        const podeAbrir = !!props.expandir && !props.impressao && total(x) > 0;
        const aberto = podeAbrir && abertos.has(k);
        return (
        <Fragment key={x.rotulo}>
        <div className={`${s.barra} ${s.barraLarga} ${props.extra ? s.barraComExtra : ''}`} data-linha>
          {podeAbrir ? (
            <button
              type="button"
              className={s.barraRotuloBotao}
              onClick={() => {
                // No modo "preencher", abrir as notas expande a lista (senão o conteúdo ficaria cortado).
                if (props.preencherAltura) setAberto(true);
                alternar(k);
              }}
              aria-expanded={aberto}
              title={`${x.rotulo} · clique para ver as notas`}
            >
              {aberto ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              <span>{x.rotulo}</span>
            </button>
          ) : (
            <span className={s.barraRotulo} title={x.rotulo}>
              {x.rotulo}
            </span>
          )}
          <span className={s.barraTrilho} style={{ display: 'flex' }} title={props.series.map((sr, i) => `${sr.nome}: ${x.partes[i]}`).join(' · ')}>
            {x.partes.map((p, i) => (p > 0 ? <span key={i} style={{ width: `${(p / max) * 100}%`, background: props.series[i].cor, height: '100%' }} /> : null))}
          </span>
          <span className={s.barraValor}>{fmtNum(total(x))}</span>
          {props.extra && <span className={s.barraExtra}>{props.extra(x)}</span>}
        </div>
        {aberto && <div className={s.barraExpandida}>{props.expandir!(x, sel)}</div>}
        </Fragment>
        );
      })}
      {props.impressao && zerados > 0 && (
        <div className={s.linhaZerados}>{props.textoZerados ? props.textoZerados(zerados) : `Demais ${zerados} itens sem ocorrência no período.`}</div>
      )}
      </div>
      </div>
      {!props.impressao && (props.preencherAltura ? aberto || ocultos > 0 : ordenados.length > inicial) && (
        <button className={s.expandir} onClick={() => setAberto(!aberto)}>
          {aberto ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          {aberto ? 'Recolher' : `Ver todos (${ordenados.length})`}
        </button>
      )}
    </Painel>
  );
}

/** Barra fina dividida em partes, com a legenda "N rótulo" de cada parte logo abaixo. */
function BarraPartes({ partes }: { partes: { rotulo: string; valor: number; cor: string }[] }) {
  const total = partes.reduce((a, p) => a + p.valor, 0);
  return (
    <div className={s.kpiPartes}>
      <div className={s.kpiPartesBarra}>
        {total > 0 && partes.map((p) => (p.valor > 0 ? <span key={p.rotulo} style={{ width: `${(p.valor / total) * 100}%`, background: p.cor }} /> : null))}
      </div>
      <div className={s.kpiPartesLegenda}>
        {partes.map((p) => (
          <span key={p.rotulo}>
            <i style={{ background: p.cor }} />
            <strong>{fmtNum(p.valor)}</strong> {p.rotulo}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Barras divididas em partes (sem painel próprio), com legenda; para usar dentro de um Painel. */
export function BarrasDivididas(props: { dados: { rotulo: string; partes: number[] }[]; series: { nome: string; cor: string }[]; grande?: boolean }) {
  const total = (x: { partes: number[] }) => x.partes.reduce((a, b) => a + b, 0);
  const linhas = [...props.dados].filter((x) => total(x) > 0).sort((a, b) => total(b) - total(a));
  const max = Math.max(1, ...linhas.map(total));
  if (!linhas.length) return <div className={s.vazio}>Sem dados no filtro atual.</div>;
  return (
    <div className={props.grande ? s.barrasGrandes : undefined} style={larguraValores(linhas.map((x) => fmtNum(total(x))))}>
      <div className={s.legenda}>
        {props.series.map((x) => (
          <span key={x.nome}>
            <i style={{ background: x.cor }} /> {x.nome}
          </span>
        ))}
      </div>
      {linhas.map((x) => (
        <div className={s.barra} key={x.rotulo}>
          <span className={s.barraRotulo} title={x.rotulo}>
            {x.rotulo}
          </span>
          <span className={s.barraTrilho} style={{ display: 'flex' }} title={props.series.map((sr, i) => `${sr.nome}: ${x.partes[i]}`).join(' · ')}>
            {x.partes.map((p, i) => (p > 0 ? <span key={i} style={{ width: `${(p / max) * 100}%`, background: props.series[i].cor, height: '100%' }} /> : null))}
          </span>
          <span className={s.barraValor}>{fmtNum(total(x))}</span>
        </div>
      ))}
    </div>
  );
}
