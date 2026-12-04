'use client';

import { ChevronDown } from '@carbon/icons-react';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import s from './topo.module.css';

/**
 * Grupo da barra superior (04/12/2026): um botão com seta que abre a lista das opções do grupo, como os menus
 * do SIG. Fecha ao clicar fora, com Esc e ao trocar de página. No celular as opções ficam soltas na linha do
 * menu (sem lista suspensa), porque a linha rola para o lado.
 */
export function MenuGrupo({ rotulo, ativo, children }: { rotulo: string; ativo: boolean; children: React.ReactNode }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const caminho = usePathname();
  useEffect(() => setAberto(false), [caminho]);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setAberto(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);
  return (
    <div ref={ref} className={s.grupo} data-aberto={aberto || undefined}>
      <button type="button" className={s.link} aria-expanded={aberto} aria-current={ativo ? 'page' : undefined} onClick={() => setAberto(!aberto)}>
        {rotulo} <ChevronDown size={14} className={s.seta} />
      </button>
      <div className={s.grupoOpcoes} onClick={() => setAberto(false)}>
        {children}
      </div>
    </div>
  );
}
