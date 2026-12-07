import { unstable_cache } from 'next/cache';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PainelCompras } from '@/components/compras/PainelCompras';
import { Topo } from '@/components/comum/Topo';
import s from '@/components/comum/pagina.module.css';
import p from '@/components/comum/painel.module.css';
import { calcularCompras, opcoesReferencia } from '@/lib/compras/calculo';
import { hojeSP } from '@/lib/compras/coleta';
import type { OpcoesReferencia, Referencia } from '@/lib/compras/tipos';
import { supabaseAdmin, usuarioCompras } from '@/lib/supabase/servidor';

export const dynamic = 'force-dynamic';

/**
 * Cálculo guardado por 15 min e compartilhado entre os usuários (07/12/2026): os dados só mudam com a coleta do SIG
 * (2 vezes ao dia) e a importação do cadastro, que limpa o cache na hora (tag "compras"). Sem isso, cada abertura da
 * tela lia ~2,4 MB do Supabase. Usa a chave secreta porque o resultado é o mesmo para todo papel do Compras; o acesso
 * é conferido antes, por usuarioCompras().
 */
const calcularGuardado = unstable_cache((hoje: string, ref: Referencia) => calcularCompras(supabaseAdmin(), hoje, ref), ['compras-painel'], {
  revalidate: 900,
  tags: ['compras'],
});
const opcoesGuardadas = unstable_cache((hoje: string) => opcoesReferencia(supabaseAdmin(), hoje), ['compras-opcoes'], { revalidate: 900, tags: ['compras'] });

/**
 * Painel do Compras (07/12/2026): as 4 abas do artefato diário com os números calculados a partir da coleta do
 * SIG2000 e do cadastro da planilha (src/lib/compras/calculo.ts; regras em docs/compras/REGRAS.md).
 */
export default async function PaginaCompras({ searchParams }: { searchParams: Promise<{ dia?: string; mes?: string }> }) {
  const usuario = await usuarioCompras();
  if (!usuario) redirect('/inicio');
  const hoje = hojeSP();
  const { dia, mes } = await searchParams;
  // Dia ou mês escolhido (07/12/2026): só vale o que está na lista de opções; o resto cai no dia de hoje.
  const opcoes = await opcoesGuardadas(hoje).catch((): OpcoesReferencia => ({ dias: [], meses: [] }));
  const ref: Referencia =
    dia && dia !== hoje && opcoes.dias.includes(dia)
      ? { tipo: 'dia', valor: dia }
      : mes && opcoes.meses.includes(mes)
        ? { tipo: 'mes', valor: mes }
        : { tipo: 'dia', valor: hoje };
  let erro = '';
  const dados = await calcularGuardado(hoje, ref).catch((e) => {
    erro = e instanceof Error ? e.message : String(e);
    return null;
  });
  const semCadastro = dados && !dados.itens.length;
  return (
    <>
      <Topo usuario={usuario} ativo="cpInicio" sistema="compras" />
      {dados && !semCadastro ? (
        <PainelCompras dados={dados} escolhas={opcoes} />
      ) : (
        <main className={s.pagina}>
          <h1 className={s.titulo}>Compras</h1>
          {erro ? (
            <div className={p.erro}>Não foi possível montar o painel: {erro}</div>
          ) : (
            <p className={s.sub}>
              Falta o cadastro da planilha (comprador, Código Compras, família, observação).{' '}
              {usuario.papel === 'leitor' ? 'Peça a um operador ou administrador do Compras para importar.' : <Link href="/compras/cadastro">Importe o Excel em Cadastro.</Link>}
            </p>
          )}
        </main>
      )}
    </>
  );
}
