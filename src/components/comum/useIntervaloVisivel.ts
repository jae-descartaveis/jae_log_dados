'use client';

import { useEffect, useRef } from 'react';

/**
 * Roda `fn` ao abrir e depois a cada `ms`, só com a aba visível (07/12/2026). Aba escondida ou minimizada não busca
 * nada no servidor; ao voltar para a aba, busca na hora. Usado pelos sinos de notificação, que ficam em todas as telas.
 */
export function useIntervaloVisivel(fn: () => void, ms: number) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let t: ReturnType<typeof setInterval> | undefined;
    const ligar = () => {
      clearInterval(t);
      t = undefined;
      if (document.visibilityState !== 'visible') return;
      ref.current();
      t = setInterval(() => ref.current(), ms);
    };
    ligar();
    document.addEventListener('visibilitychange', ligar);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', ligar);
    };
  }, [ms]);
}
