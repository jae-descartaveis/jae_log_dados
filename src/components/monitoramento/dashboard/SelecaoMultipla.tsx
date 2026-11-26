'use client';

import { ChevronDown, Search } from '@carbon/icons-react';
import { useEffect, useRef, useState } from 'react';
import { chave } from '@/lib/monitoramento/regras/normalizacao';
import s from '@/components/comum/selecao.module.css';

/** Filtro de lista com marcação múltipla e busca (vazio = todos). */
export function SelecaoMultipla(props: {
  rotulo: string;
  opcoes: string[];
  valor: string[];
  mudar: (v: string[]) => void;
  manterOrdem?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => raiz.current && !raiz.current.contains(e.target as Node) && setAberto(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  const sel = new Set(props.valor);
  const q = chave(busca);
  const filtradas = q ? props.opcoes.filter((o) => chave(o).includes(q)) : props.opcoes;
  const alternar = (o: string) => props.mudar(sel.has(o) ? props.valor.filter((x) => x !== o) : [...props.valor, o]);
  const resumo = !props.valor.length ? 'Todos' : props.valor.length === 1 ? props.valor[0] : `${props.valor.length} selecionados`;

  return (
    <div className={s.campo} ref={raiz}>
      <span className="rotulo">{props.rotulo}</span>
      <button type="button" className={s.gatilho} data-ativo={props.valor.length > 0} aria-expanded={aberto} onClick={() => setAberto(!aberto)} title={props.valor.join(', ')}>
        <span className={s.resumo}>{resumo}</span>
        <ChevronDown size={16} />
      </button>
      {aberto && (
        <div className={s.lista} role="listbox" aria-multiselectable="true">
          {props.opcoes.length > 8 && (
            <label className={s.busca}>
              <Search size={16} />
              <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={`Buscar ${props.rotulo.toLowerCase()}`} />
            </label>
          )}
          <div className={s.itens}>
            {filtradas.map((o) => (
              <label key={o} className={s.item}>
                <input type="checkbox" checked={sel.has(o)} onChange={() => alternar(o)} />
                <span>{o}</span>
              </label>
            ))}
            {!filtradas.length && <div className={s.vazio}>Nada encontrado.</div>}
          </div>
          <div className={s.rodape}>
            <span>{props.valor.length ? `${props.valor.length} marcado(s)` : 'Nenhum marcado = todos'}</span>
            <button type="button" onClick={() => props.mudar([])} disabled={!props.valor.length}>
              Limpar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
