'use client';

import { Close } from '@carbon/icons-react';
import { useEffect, useState } from 'react';
import p from '@/components/comum/painel.module.css';
import s from './inicio.module.css';

/**
 * Cartão de sistema sem acesso na tela Sistemas (10/12/2026): mesma aparência dos outros, com cadeado no botão Acessar.
 * Clicar abre o aviso de perfil sem acesso em vez de entrar no sistema.
 */
export function CartaoBloqueado({ nome, children }: { nome: string; children: React.ReactNode }) {
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [aberto]);

  return (
    <>
      <button type="button" className={`${s.cartao} ${s.bloqueado}`} onClick={() => setAberto(true)} aria-label={`${nome}: perfil sem acesso`}>
        {children}
      </button>
      {aberto && (
        <div className={s.avisoFundo} onMouseDown={(e) => e.target === e.currentTarget && setAberto(false)}>
          <div className={s.aviso} role="alertdialog" aria-modal="true" aria-labelledby="aviso-sem-acesso">
            <h2 id="aviso-sem-acesso">Perfil sem acesso</h2>
            <p>Seu perfil não tem acesso ao sistema {nome}. Para liberar, fale com o administrador do portal.</p>
            <div className={s.avisoAcoes}>
              <button type="button" className={p.botao} onClick={() => setAberto(false)} autoFocus>
                <Close size={16} /> Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
