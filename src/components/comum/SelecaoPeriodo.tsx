'use client';

import { ChevronDown } from '@carbon/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtMes } from '@/lib/monitoramento/dados/agregacoes';
import s from './selecao.module.css';

/**
 * Seletor de período com vários valores (dias, semanas ou meses). Comum ao Monitoramento e ao Agendamento
 * (padrão de período dos dois dashboards, 26/11/2026).
 * - Marque as caixinhas; Shift + clique marca tudo entre o último clicado e o atual (ex.: uma quinzena).
 * - Atalhos (visão diária): 1ª e 2ª quinzena dos últimos meses.
 * - Os dados só recarregam ao clicar em Aplicar.
 * - Nenhum marcado = todo o histórico (quando `todos` é informado; senão é obrigatório marcar ao menos um).
 */
export function SelecaoPeriodo(props: {
  rotulo: string;
  /** Opções do mais recente para o mais antigo. */
  opcoes: string[];
  valor: string[];
  aplicar: (v: string[]) => void;
  formatar: (k: string) => string;
  /** Texto do resumo quando há vários marcados. */
  resumo: string;
  /** Rótulo de "nenhum marcado" (ex.: 'Todo o histórico'); ausente = obrigatório marcar. */
  todos?: string;
  tipo: 'dia' | 'semana' | 'mes';
  desabilitado?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState<string[]>(props.valor);
  const [ultimo, setUltimo] = useState<number | null>(null);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (aberto) setRascunho(props.valor);
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const sel = new Set(rascunho);
  const clicar = (i: number, shift: boolean) => {
    const o = props.opcoes[i];
    if (shift && ultimo !== null) {
      // Marca (ou desmarca) todo o trecho entre o último clicado e este, seguindo o estado do último.
      const [a, b] = [Math.min(ultimo, i), Math.max(ultimo, i)];
      const trecho = props.opcoes.slice(a, b + 1);
      const marcar = sel.has(props.opcoes[ultimo]);
      setRascunho(marcar ? [...new Set([...rascunho, ...trecho])] : rascunho.filter((x) => !trecho.includes(x)));
    } else {
      setRascunho(sel.has(o) ? rascunho.filter((x) => x !== o) : [...rascunho, o]);
    }
    setUltimo(i);
  };

  // Atalhos: quinzenas dos 3 meses mais recentes (só dias com operação, que são as opções).
  const atalhos = useMemo(() => {
    if (props.tipo !== 'dia') return [];
    const meses = [...new Set(props.opcoes.map((d) => d.slice(0, 7)))].slice(0, 3);
    return meses.flatMap((m) => {
      const dias = props.opcoes.filter((d) => d.startsWith(m));
      const q1 = dias.filter((d) => Number(d.slice(8, 10)) <= 15);
      const q2 = dias.filter((d) => Number(d.slice(8, 10)) > 15);
      return [
        { rotulo: `1ª quinz. ${fmtMes(m)}`, dias: q1 },
        { rotulo: `2ª quinz. ${fmtMes(m)}`, dias: q2 },
      ].filter((x) => x.dias.length);
    });
  }, [props.opcoes, props.tipo]);

  const aplicar = () => {
    if (!props.todos && !rascunho.length) return;
    props.aplicar(rascunho);
    setAberto(false);
  };
  const texto = !props.valor.length ? props.todos ?? '—' : props.valor.length === 1 ? props.formatar(props.valor[0]) : props.resumo;
  const mudou = [...rascunho].sort().join() !== [...props.valor].sort().join();

  return (
    <div className={s.campo} ref={raiz}>
      <span className="rotulo">{props.rotulo}</span>
      <button
        type="button"
        className={`${s.gatilho} ${s.gatilhoLargo}`}
        data-ativo={props.valor.length > 1}
        aria-expanded={aberto}
        onClick={() => setAberto(!aberto)}
        disabled={props.desabilitado}
        title={texto}
      >
        <span className={s.resumo}>{texto}</span>
        <ChevronDown size={16} />
      </button>
      {aberto && (
        <div className={s.lista} role="listbox" aria-multiselectable="true">
          {atalhos.length > 0 && (
            <div className={s.atalhos}>
              {atalhos.map((a) => (
                <button key={a.rotulo} type="button" onClick={() => setRascunho(a.dias)} title={`${a.dias.length} dia(s) com operação`}>
                  {a.rotulo}
                </button>
              ))}
            </div>
          )}
          <div className={s.dica}>Shift + clique marca um trecho inteiro.</div>
          <div className={s.itens}>
            {props.opcoes.map((o, i) => (
              <label
                key={o}
                className={s.item}
                onClick={(e) => {
                  e.preventDefault();
                  clicar(i, e.shiftKey);
                }}
              >
                <input type="checkbox" checked={sel.has(o)} readOnly tabIndex={-1} />
                <span>{props.formatar(o)}</span>
              </label>
            ))}
          </div>
          <div className={s.rodape}>
            <span>{rascunho.length ? `${rascunho.length} marcado(s)` : props.todos ? `Nenhum = ${props.todos.toLowerCase()}` : 'Marque ao menos um'}</span>
            <span className={s.rodapeAcoes}>
              <button type="button" onClick={() => setRascunho([])} disabled={!rascunho.length}>
                Limpar
              </button>
              <button type="button" className={s.aplicar} onClick={aplicar} disabled={!mudou || (!props.todos && !rascunho.length)}>
                Aplicar
              </button>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
