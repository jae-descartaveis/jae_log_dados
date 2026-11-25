import type { CookieOptions } from '@supabase/ssr';

/**
 * O Supabase grava os cookies de login valendo 400 dias. Aqui eles viram cookies de sessão do
 * navegador (sem prazo): somem quando o navegador fecha. O fechamento da guia é tratado no cliente
 * por SessaoDaAba. Cookies de exclusão (maxAge 0, no logout) passam sem mudança.
 */
export function opcoesDeSessao(options: CookieOptions): CookieOptions {
  if (options.maxAge === 0) return options;
  const { maxAge: _m, expires: _e, ...resto } = options;
  return resto;
}
