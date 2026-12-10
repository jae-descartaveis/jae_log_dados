import { ArrowRight } from '@carbon/icons-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { usuarioPortal, type Papel, type Sistema } from '@/lib/supabase/servidor';
import s from './inicio.module.css';

export const dynamic = 'force-dynamic';

const NOME_PAPEL: Record<Papel, string> = { admin: 'Administrador', operador: 'Operador', leitor: 'Leitor' };

// Ordem do grid (09/12/2026): Monitoramento, Estoque, Agendamento; embaixo Compras e Fiscal (10/12/2026; Vendas entra depois).
// Etiqueta temporária na capa (10/12/2026): Estoque em desenvolvimento, Compras em expansão. Tirar quando acabar.
const ETIQUETA = { desenvolvimento: 'Em desenvolvimento', expansao: 'Em expansão' } as const;

const SISTEMAS: { id: Sistema; nome: string; descricao: string; href: string; capa: string; etiqueta?: keyof typeof ETIQUETA }[] = [
  {
    id: 'monitoramento',
    nome: 'Monitoramento',
    descricao: 'Indicadores de entregas, devoluções e rotas: dashboard, comparativo e acompanhamento ao vivo.',
    href: '/dashboard',
    capa: '/sistemas/monitoramento.webp',
  },
  {
    id: 'estoque',
    nome: 'Estoque',
    descricao: 'Endereçamento de picking dos galpões GP 85, GP 101 e GP 661, com descrição, estoque e último recebimento do SIG.',
    href: '/estoque/picking',
    capa: '/sistemas/estoque.webp',
    etiqueta: 'desenvolvimento',
  },
  {
    id: 'agendamento',
    nome: 'Agendamento',
    descricao: 'Agendamento de entregas a partir das ordens de compra.',
    href: '/agendamento',
    capa: '/sistemas/agendamento.webp',
  },
  {
    id: 'compras',
    nome: 'Compras',
    descricao: 'Gestão de compras junto aos fornecedores. Módulo em estruturação.',
    href: '/compras',
    capa: '/sistemas/compras.webp',
    etiqueta: 'expansao',
  },
  {
    id: 'fiscal',
    nome: 'Fiscal',
    descricao: 'Avaliação e liberação das devoluções e o Relatório de movimentação para assinar, num só lugar.',
    href: '/fiscal/devolucoes',
    capa: '/sistemas/fiscal.webp',
  },
];

/** Tela logo depois do login: o usuário escolhe em qual sistema entrar. Só aparecem os sistemas liberados para ele. */
export default async function PaginaInicio() {
  const usuario = await usuarioPortal();
  if (!usuario) redirect('/sem-acesso');
  const liberados = SISTEMAS.filter((x) => usuario.papeis[x.id]);
  // Só um sistema liberado: entra direto nele, sem a tela de escolha.
  if (liberados.length === 1) redirect(liberados[0].href);

  return (
    <>
      <Topo usuario={usuario} ativo="sistemas" sistema="portal" />
      <main className={s.pagina}>
        <h1 className={s.titulo}>Sistemas de Logística JAE</h1>
        <p className={s.sub}>Escolha o sistema que deseja acessar.</p>
        {liberados.length === 0 ? (
          <div className={s.vazio}>Nenhum sistema liberado para o seu usuário. Peça ao administrador para liberar o acesso.</div>
        ) : (
          <div className={s.grade}>
            {liberados.map((x) => (
              <Link key={x.id} href={x.href} className={s.cartao}>
                <div className={s.capaCaixa}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={x.capa} alt="" className={s.capa} />
                  {x.etiqueta && <span className={`${s.etiqueta} ${s[x.etiqueta]}`}>{ETIQUETA[x.etiqueta]}</span>}
                </div>
                <div className={s.corpo}>
                  <div className={s.nomeLinha}>
                    <h2 className={s.nome}>{x.nome}</h2>
                    <span className={s.papel}>{NOME_PAPEL[usuario.papeis[x.id]!]}</span>
                  </div>
                  <p className={s.descricao}>{x.descricao}</p>
                  <span className={s.acessar}>
                    Acessar <ArrowRight size={16} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
