import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { opcoesDeSessao } from '@/lib/supabase/cookies';

/** Renova a sessão a cada requisição e manda para /login quem não está autenticado. */
export async function middleware(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (lista: { name: string; value: string; options: CookieOptions }[]) => {
        lista.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        lista.forEach(({ name, value, options }) => res.cookies.set(name, value, opcoesDeSessao(options)));
      },
    },
  });
  const { data } = await sb.auth.getUser();
  const publica = req.nextUrl.pathname.startsWith('/login');
  if (!data.user && !publica) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }
  if (data.user && publica) {
    const url = req.nextUrl.clone();
    url.pathname = '/inicio';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return res;
}

export const config = {
  // Ícone da aba (src/app/icon.png e apple-icon.png) também é público: aparece na tela de login.
  // Robô do SIG (Cadastro de Clientes): arquivos de instalação e a rota do plano, que se protege pela senha de 15 min.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|marca/|sistemas/|robo-sig/|api/clientes/robo-sig|api/clientes/descarte|api/clientes/serasa-teste|api/clientes/agente-aprendizado|api/clientes/boletos-carteira).*)'],
};
