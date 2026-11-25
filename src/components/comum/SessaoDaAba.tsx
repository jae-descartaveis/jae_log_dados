'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { encerrarSessaoDaAba } from '@/app/(auth)/acoes';

const CHAVE = 'jae.sessaoDaAba';
const CANAL = 'jae-sessao';
const ESPERA_MS = 400;

/** Telas que não passam pela regra: o login (onde a guia ganha a marca) e o relatório que o gerador de PDF abre. */
const livre = (p: string) => p.startsWith('/login') || p.startsWith('/relatorio');

function lerMarca() {
  try {
    return sessionStorage.getItem(CHAVE) === '1';
  } catch {
    return false;
  }
}
function gravarMarca() {
  try {
    sessionStorage.setItem(CHAVE, '1');
  } catch {
    /* sem sessionStorage: segue sem a marca */
  }
}

/**
 * Pede login de novo quando a guia é fechada e aberta depois, sem pedir a cada atualização (F5 / Ctrl+F5).
 *
 * A marca fica no sessionStorage, que sobrevive à atualização da página mas some quando a guia fecha.
 * Guia nova sem marca pergunta às outras guias abertas do sistema (BroadcastChannel): se alguma
 * responder, herda a marca (abrir uma segunda guia não derruba ninguém); se nenhuma responder, o
 * login é encerrado neste navegador e a guia vai para /login.
 */
export function SessaoDaAba() {
  const caminho = usePathname();
  const [verificando, setVerificando] = useState(false);

  // Responde às guias novas enquanto esta guia tiver a marca.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const canal = new BroadcastChannel(CANAL);
    canal.onmessage = (e) => {
      if (e.data === 'alguem-ai' && lerMarca()) canal.postMessage('sim');
    };
    return () => canal.close();
  }, []);

  useEffect(() => {
    if (livre(caminho)) {
      if (caminho.startsWith('/login')) gravarMarca();
      return;
    }
    if (lerMarca() || navigator.webdriver) return;

    setVerificando(true);
    let encerrado = false;
    const canal = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CANAL) : null;
    if (canal) {
      canal.onmessage = (e) => {
        if (e.data !== 'sim' || encerrado) return;
        encerrado = true;
        gravarMarca();
        setVerificando(false);
        canal.close();
      };
      canal.postMessage('alguem-ai');
    }
    const t = setTimeout(async () => {
      if (encerrado) return;
      encerrado = true;
      canal?.close();
      try {
        await encerrarSessaoDaAba();
      } finally {
        window.location.replace('/login');
      }
    }, ESPERA_MS);
    return () => {
      clearTimeout(t);
      canal?.close();
    };
  }, [caminho]);

  if (!verificando) return null;
  return (
    <div
      role="status"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'var(--fundo)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 14,
        color: 'var(--texto-sec)',
      }}
    >
      Verificando acesso...
    </div>
  );
}
