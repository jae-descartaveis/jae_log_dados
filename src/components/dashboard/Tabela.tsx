'use client';

import { ChevronLeft, ChevronRight, Search } from '@carbon/icons-react';
import { useMemo, useState } from 'react';
import { chave } from '@/lib/regras/normalizacao';
import s from './dashboard.module.css';

export interface Coluna<T> {
  rotulo: string;
  valor: (t: T) => string | number | null;
  render?: (t: T) => React.ReactNode;
  num?: boolean;
  mono?: boolean;
}

interface Props<T> {
  linhas: T[];
  colunas: Coluna<T>[];
  porPagina?: number;
  buscavel?: boolean;
  placeholderBusca?: string;
  ordemInicial?: { coluna: number; desc: boolean };
}

export function Tabela<T>({ linhas, colunas, porPagina = 100, buscavel, placeholderBusca, ordemInicial }: Props<T>) {
  const [ordem, setOrdem] = useState(ordemInicial ?? { coluna: -1, desc: false });
  const [busca, setBusca] = useState('');
  const [pagina, setPagina] = useState(0);

  const filtradas = useMemo(() => {
    const q = chave(busca);
    let r = q ? linhas.filter((l) => colunas.some((c) => chave(c.valor(l)).includes(q))) : linhas;
    if (ordem.coluna >= 0) {
      const c = colunas[ordem.coluna];
      r = [...r].sort((a, b) => {
        const va = c.valor(a), vb = c.valor(b);
        const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va ?? '').localeCompare(String(vb ?? ''), 'pt-BR');
        return ordem.desc ? -cmp : cmp;
      });
    }
    return r;
  }, [linhas, colunas, busca, ordem]);

  const paginas = Math.max(1, Math.ceil(filtradas.length / porPagina));
  const pag = Math.min(pagina, paginas - 1);
  const visiveis = filtradas.slice(pag * porPagina, (pag + 1) * porPagina);

  const ordenar = (i: number) => setOrdem((o) => ({ coluna: i, desc: o.coluna === i ? !o.desc : !!colunas[i].num }));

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
        <table className={s.tabela}>
          <thead>
            <tr>
              {colunas.map((c, i) => (
                <th key={c.rotulo} data-num={c.num} onClick={() => ordenar(i)} aria-sort={ordem.coluna === i ? (ordem.desc ? 'descending' : 'ascending') : 'none'}>
                  {c.rotulo}
                  {ordem.coluna === i ? (ordem.desc ? ' ↓' : ' ↑') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((l, i) => (
              <tr key={i}>
                {colunas.map((c) => {
                  const v = c.render ? c.render(l) : c.valor(l);
                  return (
                    <td key={c.rotulo} data-num={c.num} className={c.mono ? 'mono' : undefined} title={typeof v === 'string' ? v : undefined}>
                      {v ?? '—'}
                    </td>
                  );
                })}
              </tr>
            ))}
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
