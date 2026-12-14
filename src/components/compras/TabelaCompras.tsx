'use client';

import { useMemo, useState, type ReactNode } from 'react';
import d from '@/components/monitoramento/dashboard/dashboard.module.css';
import s from './compras.module.css';

/**
 * Tabela do Compras (07/12/2026), com o comportamento das tabelas do artefato original:
 * - clique no cabeçalho ordena (números e datas: maior primeiro; texto: A→Z; o 2º clique inverte; vazios no fim);
 * - linha de filtro por coluna (lista quando a coluna tem até 40 textos diferentes; senão "contém", e em números e
 *   datas aceita >, <, >=, <= e =, ex.: >10);
 * - Copiar p/ Excel (colar com Ctrl+V) e Baixar Excel (.xlsx com uma aba de filtros), sempre com todas as linhas.
 */

export type Valor = string | number | null;
export interface Coluna<T> {
  rotulo: string;
  /** Valor usado para ordenar, filtrar e exportar. Datas em AAAA-MM-DD. */
  valor: (l: T) => Valor;
  /** Como aparece na tela (padrão: o valor formatado). */
  mostrar?: (l: T) => ReactNode;
  /** Casas decimais dos números (padrão 0). */
  casas?: number;
  /** Coluna só visual (ex.: barra de posição): não filtra, não ordena, não exporta. */
  visual?: boolean;
  /** Título do grupo (linha de cima do cabeçalho, uma célula para as colunas seguidas do mesmo grupo). */
  grupo?: string;
}

const norm = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
const ehData = (v: Valor) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const dmy = (iso: string) => iso.split('-').reverse().join('/');
export const fmt = (v: number | null | undefined, casas = 0) =>
  v === null || v === undefined || Number.isNaN(v) ? '–' : v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const texto = (v: Valor, casas = 0) => (v === null || v === '' ? '–' : typeof v === 'number' ? fmt(v, casas) : ehData(v) ? dmy(v) : v);

/** "10" ou "1.234,5" → número; "05/12" ou "05/12/2026" → AAAA-MM-DD (para comparar com datas). */
function lerAlvo(q: string, data: boolean): number | string | null {
  if (data) {
    const m = q.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);
    if (!m) return null;
    return `${m[3] ?? new Date().getFullYear()}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  const n = Number(q.replace(/\./g, '').replace(',', '.'));
  return Number.isNaN(n) ? null : n;
}

function casa(v: Valor, f: { lista: boolean; q: string }): boolean {
  if (!f.q) return true;
  if (f.lista) return texto(v) === f.q;
  const m = f.q.trim().match(/^(>=|<=|>|<|=)\s*(.+)$/);
  if (m && (typeof v === 'number' || ehData(v))) {
    const alvo = lerAlvo(m[2].trim(), ehData(v));
    if (alvo === null || v === null) return false;
    const a = v as number | string;
    return m[1] === '>' ? a > alvo : m[1] === '<' ? a < alvo : m[1] === '>=' ? a >= alvo : m[1] === '<=' ? a <= alvo : a === alvo;
  }
  return norm(texto(v)).includes(norm(f.q));
}

export function TabelaCompras<T>({
  titulo,
  colunas,
  linhas,
  chave,
  limite = 300,
  altura = 420,
  onLinha,
  selecionada,
  fixa,
  contexto = [],
  vazio = 'Nenhum item.',
  classe,
}: {
  titulo: string;
  colunas: Coluna<T>[];
  linhas: T[];
  chave: (l: T, i: number) => string | number;
  /** Máximo de linhas na tela (0 = todas); a exportação traz todas. */
  limite?: number;
  altura?: number;
  onLinha?: (l: T) => void;
  selecionada?: (l: T) => boolean;
  /** Linhas que ficam sempre no fim (TOTAL). */
  fixa?: (l: T) => boolean;
  /** Filtros da tela, para a aba "Filtros" do Excel. */
  contexto?: [string, string][];
  vazio?: string;
  /** Classe extra da tabela (ex.: espaçamento próprio do Vendas). */
  classe?: string;
}) {
  const [ordem, setOrdem] = useState<{ c: number; dir: 1 | -1 } | null>(null);
  const [filtros, setFiltros] = useState<Record<number, string>>({});
  const [aviso, setAviso] = useState('');

  // Colunas de texto com poucos valores diferentes viram lista no filtro.
  const listas = useMemo(
    () =>
      colunas.map((c) => {
        if (c.visual) return null;
        const vs = new Set<string>();
        for (const l of linhas) {
          if (fixa?.(l)) continue;
          const v = c.valor(l);
          if (typeof v === 'number' || ehData(v) || (typeof v === 'string' && /^\d{6}-\d$/.test(v))) return null;
          if (v) vs.add(String(v));
          if (vs.size > 40) return null;
        }
        return vs.size ? [...vs].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })) : null;
      }),
    [colunas, linhas, fixa],
  );

  const visiveis = useMemo(() => {
    const ativos = Object.entries(filtros).filter(([, q]) => q);
    let r = linhas.filter((l) => fixa?.(l) || ativos.every(([c, q]) => casa(colunas[+c].valor(l), { lista: !!listas[+c], q })));
    if (ordem) {
      const col = colunas[ordem.c];
      r = r
        .map((l, i) => ({ l, i, v: col.valor(l) }))
        .sort((a, b) => {
          const fa = !!fixa?.(a.l),
            fb = !!fixa?.(b.l);
          if (fa !== fb) return fa ? 1 : -1;
          const va = a.v === '' ? null : a.v,
            vb = b.v === '' ? null : b.v;
          if (va === null && vb === null) return a.i - b.i;
          if (va === null) return 1;
          if (vb === null) return -1;
          const x = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'pt-BR', { numeric: true, sensitivity: 'base' });
          return x * ordem.dir || a.i - b.i;
        })
        .map((x) => x.l);
    }
    return r;
  }, [linhas, filtros, ordem, colunas, listas, fixa]);

  const ordenar = (c: number) => {
    if (colunas[c].visual) return;
    if (ordem?.c === c) return setOrdem({ c, dir: ordem.dir === 1 ? -1 : 1 });
    const v = linhas.map(colunas[c].valor).find((x) => x !== null && x !== '');
    setOrdem({ c, dir: typeof v === 'number' || ehData(v ?? null) ? -1 : 1 });
  };
  const exportaveis = colunas.map((c, i) => ({ c, i })).filter((x) => !x.c.visual);
  const nomeCol = (c: Coluna<T>) => (c.grupo ? `${c.grupo} ${c.rotulo}` : c.rotulo);
  // Grupos do cabeçalho (vendas, 14/12/2026): colunas seguidas com o mesmo grupo viram uma célula só na linha de cima.
  const grupos: { nome: string; n: number; ini: number }[] = [];
  if (colunas.some((c) => c.grupo))
    colunas.forEach((c, i) => {
      const g = c.grupo ?? '';
      const ult = grupos[grupos.length - 1];
      if (ult && g && ult.nome === g) ult.n++;
      else grupos.push({ nome: g, n: 1, ini: i });
    });
  const inicioGrupo = new Set(grupos.filter((g) => g.nome && g.ini > 0).map((g) => g.ini));
  const fimGrupo = new Set(grupos.filter((g) => g.nome).map((g) => g.ini + g.n));
  const ativos = Object.values(filtros).filter(Boolean).length;
  const mostrar = (msg: string) => {
    setAviso(msg);
    setTimeout(() => setAviso(''), 4000);
  };

  const copiar = async () => {
    const tsv = [exportaveis.map((x) => nomeCol(x.c)), ...visiveis.map((l) => exportaveis.map((x) => texto(x.c.valor(l), x.c.casas)))].map((r) => r.join('\t')).join('\n');
    try {
      await navigator.clipboard.writeText(tsv);
      mostrar(`Tabela copiada (${fmt(visiveis.length)} linhas). Cole no Excel com Ctrl+V.`);
    } catch {
      mostrar('O navegador não deixou copiar. Use "Baixar Excel".');
    }
  };
  const baixar = async () => {
    // A biblioteca do Excel só é carregada quando alguém baixa (deixa a tela mais leve).
    const XLSX = await import('xlsx');
    const corpo = visiveis.map((l) => exportaveis.map((x) => {
      const v = x.c.valor(l);
      return ehData(v) ? dmy(v as string) : v ?? '';
    }));
    const ws = XLSX.utils.aoa_to_sheet([[titulo], [], exportaveis.map((x) => nomeCol(x.c)), ...corpo]);
    ws['!cols'] = exportaveis.map((x, j) => ({ wch: Math.min(48, Math.max(nomeCol(x.c).length + 2, ...corpo.slice(0, 300).map((r) => String(r[j] ?? '').length + 1), 6)) }));
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 2, c: 0 }, e: { r: 2 + corpo.length, c: exportaveis.length - 1 } }) };
    const filtrosColuna = Object.entries(filtros)
      .filter(([, q]) => q)
      .map(([c, q]) => [`Coluna ${nomeCol(colunas[+c])}`, q]);
    const wf = XLSX.utils.aoa_to_sheet([['Filtro', 'Valor'], ...contexto, ...filtrosColuna]);
    wf['!cols'] = [{ wch: 28 }, { wch: 52 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Tabela');
    XLSX.utils.book_append_sheet(wb, wf, 'Filtros');
    const nome = titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w .,()+=-]/g, '-').slice(0, 90);
    XLSX.writeFile(wb, `${nome}.xlsx`);
    mostrar('Download iniciado.');
  };

  const na = limite ? visiveis.slice(0, limite) : visiveis;
  return (
    <>
      <div className={s.ferramentas}>
        {aviso && <span className={s.aviso}>{aviso}</span>}
        <button className={s.ferramenta} data-on={ativos > 0 || undefined} onClick={() => setFiltros({})} title="Limpa os filtros das colunas desta tabela">
          {ativos ? `Limpar filtros (${ativos})` : 'Limpar filtros'}
        </button>
        <button className={s.ferramenta} onClick={copiar} title="Copia a tabela para colar no Excel com Ctrl+V">
          Copiar p/ Excel
        </button>
        <button className={s.ferramenta} onClick={baixar} title="Baixa um arquivo .xlsx com a tabela e os filtros">
          Baixar Excel
        </button>
      </div>
      <div className={d.tabelaCaixa} style={{ maxHeight: altura }}>
        <table className={`${d.tabela} ${s.tabela} ${classe ?? ''}`}>
          <thead className={grupos.length ? s.cabGrupos : undefined}>
            {grupos.length > 0 && (
              <tr className={s.linhaGrupo}>
                {grupos.map((g) => (
                  <th key={g.ini} colSpan={g.n} data-grupo={g.nome ? true : undefined} data-ini={inicioGrupo.has(g.ini) || fimGrupo.has(g.ini) || undefined}>
                    {g.nome}
                  </th>
                ))}
              </tr>
            )}
            <tr>
              {colunas.map((c, i) => {
                const num = typeof linhas.map(c.valor).find((x) => x !== null && x !== '') === 'number';
                return (
                  <th
                    key={c.rotulo + i}
                    data-num={num || undefined}
                    data-ini={inicioGrupo.has(i) || fimGrupo.has(i) || undefined}
                    className={c.visual ? undefined : s.ordenavel}
                    onClick={() => ordenar(i)}
                    aria-sort={ordem?.c === i ? (ordem.dir === 1 ? 'ascending' : 'descending') : 'none'}
                    title={c.visual ? undefined : 'Clique para ordenar'}
                  >
                    {c.rotulo}
                    {!c.visual && <i className={s.seta}>{ordem?.c === i ? (ordem.dir === 1 ? '▲' : '▼') : '↕'}</i>}
                  </th>
                );
              })}
            </tr>
            <tr className={s.linhaFiltro}>
              {colunas.map((c, i) => (
                <th key={c.rotulo + i} data-ini={inicioGrupo.has(i) || fimGrupo.has(i) || undefined}>
                  {c.visual ? null : listas[i] ? (
                    <select value={filtros[i] ?? ''} data-on={!!filtros[i] || undefined} onChange={(e) => setFiltros({ ...filtros, [i]: e.target.value })} aria-label={`Filtrar ${nomeCol(c)}`}>
                      <option value="">Todos</option>
                      {listas[i]!.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={filtros[i] ?? ''}
                      data-on={!!filtros[i] || undefined}
                      onChange={(e) => setFiltros({ ...filtros, [i]: e.target.value })}
                      placeholder="Filtrar"
                      aria-label={`Filtrar ${nomeCol(c)}`}
                      title="Contém o texto. Em números e datas use >, <, >=, <= ou = (ex.: >10, <=5, =0)"
                    />
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {na.map((l, i) => (
              <tr
                key={chave(l, i)}
                onClick={onLinha ? () => onLinha(l) : undefined}
                data-aberta={selecionada?.(l) || undefined}
                className={fixa?.(l) ? s.total : onLinha ? s.clicavel : undefined}
              >
                {colunas.map((c, j) => {
                  const v = c.valor(l);
                  return (
                    <td key={j} data-num={typeof v === 'number' || undefined} data-ini={inicioGrupo.has(j) || fimGrupo.has(j) || undefined}>
                      {c.mostrar ? c.mostrar(l) : texto(v, c.casas)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!visiveis.length && <div className={d.vazio}>{linhas.length ? 'Nenhum item com os filtros aplicados.' : vazio}</div>}
      </div>
      {limite > 0 && visiveis.length > limite && (
        <div className={s.rodape}>
          Mostrando {fmt(limite)} de {fmt(visiveis.length)}. A exportação traz todas as linhas.
        </div>
      )}
    </>
  );
}
