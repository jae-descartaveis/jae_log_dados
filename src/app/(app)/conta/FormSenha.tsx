'use client';

import { Password } from '@carbon/icons-react';
import { useActionState } from 'react';
import m from '@/components/dashboard/montar.module.css';
import { trocarSenha } from './acoes';

export function FormSenha() {
  const [r, acao, enviando] = useActionState(trocarSenha, null);
  return (
    <form action={acao} className={m.campos} style={{ background: 'var(--superficie)', border: '1px solid var(--borda)', padding: 20 }}>
      <h2 className="rotulo">Trocar senha</h2>
      <label>
        <span className="rotulo">Senha atual</span>
        <input name="atual" type="password" autoComplete="current-password" required />
      </label>
      <label>
        <span className="rotulo">Nova senha (mínimo 8 caracteres)</span>
        <input name="nova" type="password" autoComplete="new-password" minLength={8} required />
      </label>
      <label>
        <span className="rotulo">Repita a nova senha</span>
        <input name="repetir" type="password" autoComplete="new-password" minLength={8} required />
      </label>
      {r && (
        <div
          style={{
            borderLeft: `3px solid ${r.ok ? 'var(--verde)' : 'var(--vermelho)'}`,
            background: r.ok ? 'var(--verde-bg)' : 'var(--vermelho-bg)',
            padding: '8px 10px',
            fontSize: 13,
          }}
        >
          {r.mensagem}
        </div>
      )}
      <div>
        <button className={m.botaoPrim} disabled={enviando}>
          <Password size={16} /> {enviando ? 'Salvando...' : 'Trocar senha'}
        </button>
      </div>
    </form>
  );
}
