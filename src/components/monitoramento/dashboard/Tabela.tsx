'use client';

import { ChevronDown, ChevronLeft, ChevronRight, Search } from '@carbon/icons-react';
import { Fragment, useMemo, useState } from 'react';
import { chave } from '@/lib/monitoramento/regras/normalizacao';
import s from './dashboard.module.css';

export interface Coluna<T> {
  rotulo: string;
  valor: (t: T) => string | number | null;
  render?: (t: T) => React.ReactNode;
  num?: boolean;
  mono?: boolean;
  /** Largura fixa da coluna (só na tabela ajustada). */
  largura?: string;
}

interface Props<T> {
  linhas: T[];
  colunas: Coluna<T>[];
  porPagina?: number;
  buscavel?: boolean;
  placeholderBusca?: string;
  ordemInicial?: { coluna: number; desc: boolean };
  /** Relatório PDF: sem busca, sem paginação, sem rolagem interna. */
  impressao?: boolean;
  /** Só com impressao: máximo de linhas (null = todas). */
  limite?: number | null;
  /** Na tela: conteúdo extra mostrado ao expandir a linha (seta à esquerda). */
  expandir?: (l: T) => React.ReactNode;
  /** Cabe na largura do quadro: texto quebra em linhas em vez de rolar para o lado. */
  ajustada?: boolean;
}

export function Tabela<T>(props: Props<T>) {
  const { linhas, colunas, porPagina = 100, buscavel, placeholderBusca, ordemInicial } = props;
  if (props.impressao) return <TabelaImpressao linhas={linhas} colunas={colunas} ordemInicial={ordemInicial} limite={props.limite ?? null} ajustada={props.ajustada} />;
  return <TabelaTela linhas={linhas} colunas={colunas} porPagina={porPagina} buscavel={buscavel} placeholderBusca={placeholderBusca} ordemInicial={ordemInicial} expandir={props.expandir} ajustada={props.ajustada} />;
}

function ordenar<T>(linhas: T[], colunas: Coluna<T>[], ordem: { coluna: number; desc: boolean }) {
  if (ordem.coluna < 0) return linhas;
  const c = colunas[ordem.coluna];
  return [...linhas].sort((a, b) => {
    const va = c.valor(a), vb = c.valor(b);
    const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va ?? '').localeCompare(String(vb ?? ''), 'pt-BR');
    return ordem.desc ? -cmp : cmp;
  });
}

function Celulas<T>({ l, colunas }: { l: T; colunas: Coluna<T>[] }) {
  return (
    <>
      {colunas.map((c) => {
        const v = c.render ? c.render(l) : c.valor(l);
        // Em todas as tabelas (24/11/2026): reentregas no marrom, cancelamentos no vermelho e realizados/entregues no verde, quando há algum.
        const bruto = c.valor(l);
        const tom = typeof bruto === 'number' && bruto > 0 ? (/^reent/i.test(c.rotulo) ? 'reentrega' : /^cancel/i.test(c.rotulo) ? 'cancelamento' : /^(realiz|entreg)/i.test(c.rotulo) ? 'entregue' : undefined) : undefined;
        return (
          <td key={c.rotulo} data-num={c.num} data-tom={tom} className={c.mono ? 'mono' : undefined} title={typeof v === 'string' ? v : undefined}>
            {v ?? '—'}
          </td>
        );
      })}
    </>
  );
}

/** Larguras fixas das colunas na tabela ajustada (as sem largura dividem o resto). */
function Larguras<T>({ colunas, ajustada, expandir }: { colunas: Coluna<T>[]; ajustada?: boolean; expandir?: boolean }) {
  if (!ajustada) return null;
  return (
    <colgroup>
      {expandir && <col style={{ width: 32 }} />}
      {colunas.map((c) => (
        <col key={c.rotulo} style={c.largura ? { width: c.largura } : undefined} />
      ))}
    </colgroup>
  );
}

function TabelaImpressao<T>({ linhas, colunas, ordemInicial, limite, ajustada }: { linhas: T[]; colunas: Coluna<T>[]; ordemInicial?: { coluna: number; desc: boolean }; limite: number | null; ajustada?: boolean }) {
  const ordenadas = ordenar(linhas, colunas, ordemInicial ?? { coluna: -1, desc: false });
  const visiveis = limite ? ordenadas.slice(0, limite) : ordenadas;
  return (
    <div>
      <table className={`${s.tabela} ${s.tabelaImpressao}${ajustada ? ` ${s.tabelaAjustada}` : ''}`}>
        <Larguras colunas={colunas} ajustada={ajustada} />
        <thead>
          <tr>
            {colunas.map((c) => (
              <th key={c.rotulo} data-num={c.num}>{c.rotulo}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visiveis.map((l, i) => (
            <tr key={i}>
              <Celulas l={l} colunas={colunas} />
            </tr>
          ))}
        </tbody>
      </table>
      {!visiveis.length && <div className={s.vazio}>Nenhum registro no filtro atual.</div>}
      {visiveis.length < linhas.length && (
        <div className={s.rodapeTabela}>
          Mostrando {visiveis.length} de {linhas.length.toLocaleString('pt-BR')} registros. Gere o relatório com &quot;tabelas completas&quot; para ver todos.
        </div>
      )}
    </div>
  );
}

function TabelaTela<T>({ linhas, colunas, porPagina = 100, buscavel, placeholderBusca, ordemInicial, expandir, ajustada }: Omit<Props<T>, 'impressao' | 'limite'>) {
  const [abertas, setAbertas] = useState<Set<T>>(new Set());
  const alternar = (l: T) => setAbertas((a) => { const n = new Set(a); if (n.has(l)) n.delete(l); else n.add(l); return n; });
  const [ordem, setOrdem] = useState(ordemInicial ?? { coluna: -1, desc: false });
  const [busca, setBusca] = useState('');
  const [pagina, setPagina] = useState(0);

  const filtradas = useMemo(() => {
    const q = chave(busca);
    const r = q ? linhas.filter((l) => colunas.some((c) => chave(c.valor(l)).includes(q))) : linhas;
    return ordenar(r, colunas, ordem);
  }, [linhas, colunas, busca, ordem]);

  const paginas = Math.max(1, Math.ceil(filtradas.length / porPagina));
  const pag = Math.min(pagina, paginas - 1);
  const visiveis = filtradas.slice(pag * porPagina, (pag + 1) * porPagina);

  const clicarColuna = (i: number) => setOrdem((o) => ({ coluna: i, desc: o.coluna === i ? !o.desc : !!colunas[i].num }));

  return (
    <div>
      {buscavel && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <Search size={16} style={{ color: 'var(--texto-sec)' }} />
          <input
            className={s.busca}
            type="search"
            placeholder={placeholderBusca ?? 'Buscar'}
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              setPagina(0);
            }}
          />
        </div>
      )}
      <div className={s.tabelaCaixa}>
        <table className={ajustada ? `${s.tabela} ${s.tabelaAjustada}` : s.tabela}>
          <Larguras colunas={colunas} ajustada={ajustada} expandir={!!expandir} />
          <thead>
            <tr>
              {expandir && <th aria-label="Expandir" style={{ width: 32 }} />}
              {colunas.map((c, i) => (
                <th key={c.rotulo} data-num={c.num} onClick={() => clicarColuna(i)} aria-sort={ordem.coluna === i ? (ordem.desc ? 'descending' : 'ascending') : 'none'}>
                  {c.rotulo}
                  {ordem.coluna === i ? (ordem.desc ? ' ↓' : ' ↑') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((l, i) => {
              const aberta = abertas.has(l);
              return (
                <Fragment key={i}>
                  <tr data-aberta={aberta || undefined}>
                    {expandir && (
                      <td style={{ width: 32, padding: 0 }}>
                        <button type="button" className={s.expandirLinha} onClick={() => alternar(l)} aria-expanded={aberta} aria-label={aberta ? 'Recolher' : 'Expandir'}>
                          {aberta ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </button>
                      </td>
                    )}
                    <Celulas l={l} colunas={colunas} />
                  </tr>
                  {expandir && aberta && (
                    <tr className={s.linhaExpandida}>
                      <td colSpan={colunas.length + 1}>{expandir(l)}</td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {!visiveis.length && <div className={s.vazio}>Nenhum registro no filtro atual.</div>}
      </div>
      <div className={s.rodapeTabela}>
        <span>
          {filtradas.length.toLocaleString('pt-BR')} registro(s)
          {paginas > 1 && ` · página ${pag + 1} de ${paginas}`}
        </span>
        {paginas > 1 && (
          <span style={{ display: 'flex', gap: 4 }}>
            <button className={s.botao} onClick={() => setPagina(pag - 1)} disabled={pag === 0} aria-label="Página anterior">
              <ChevronLeft size={16} />
            </button>
            <button className={s.botao} onClick={() => setPagina(pag + 1)} disabled={pag >= paginas - 1} aria-label="Próxima página">
              <ChevronRight size={16} />
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
