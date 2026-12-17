import { ArrowRight } from '@carbon/icons-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { usuarioPortal, type Papel, type Sistema } from '@/lib/supabase/servidor';
import s from './inicio.module.css';

export const dynamic = 'force-dynamic';

const NOME_PAPEL: Record<Papel, string> = { admin: 'Administrador', operador: 'Operador', leitor: 'Leitor' };

// Ordem do grid (09/12/2026): Monitoramento, Estoque, Agendamento; embaixo Compras, Fiscal (10/12/2026), Cadastro de Clientes e Vendas (11/12/2026), BI Vendas (17/12/2026).
const SISTEMAS: { id: Sistema; nome: string; descricao: string; href: string; capa: string }[] = [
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
  },
  {
    id: 'fiscal',
    nome: 'Fiscal',
    descricao: 'Avaliação e liberação das devoluções e o Relatório de movimentação para assinar, num só lugar.',
    href: '/fiscal/devolucoes',
    capa: '/sistemas/fiscal.webp',
  },
  {
    id: 'clientes',
    nome: 'Cadastro de Clientes',
    descricao: 'Solicitação de cadastro de cliente pelo vendedor, com documentos, análise e limite de crédito pelo setor de cadastro, até o cliente entrar no SIG.',
    href: '/clientes',
    capa: '/sistemas/clientes.webp',
  },
  {
    id: 'vendas',
    nome: 'Vendas',
    descricao: 'Faturado do mês contra a meta, com markup, clientes e carteira, e a parcial do dia com os pedidos do SIG contra a meta diária.',
    href: '/vendas',
    capa: '/sistemas/vendas.webp',
  },
  {
    id: 'bi',
    nome: 'BI Vendas',
    descricao: 'Análise das vendas do SIG até o dia anterior: evolução, positivação, rankings e prazo de pagamento, com exportação para Excel.',
    href: '/bi',
    capa: '/sistemas/bi.webp',
  },
];

/**
 * Tela logo depois do login. Desde 16/12/2026 mostra só os sistemas liberados para o usuário (os sem acesso nem
 * aparecem) e, se houver um só, entra direto nele. O administrador sempre vê esta tela, porque é dela que vai para
 * Usuários.
 */
export default async function PaginaInicio() {
  const usuario = await usuarioPortal();
  if (!usuario) redirect('/sem-acesso');
  const liberados = SISTEMAS.filter((x) => usuario.papeis[x.id]);
  if (liberados.length === 1 && !usuario.administrador) redirect(liberados[0].href);
  const algum = liberados.length > 0;

  return (
    <>
      <Topo usuario={usuario} ativo="sistemas" sistema="portal" />
      <main className={s.pagina}>
        <h1 className={s.titulo}>Sistemas de Dados JAE</h1>
        <p className={s.sub}>Escolha o sistema que deseja acessar.</p>
        {!algum && <div className={s.vazio}>Nenhum sistema liberado para o seu usuário. Peça ao administrador para liberar o acesso.</div>}
        <div className={s.grade}>
          {liberados.map((x) => {
            const papel = usuario.papeis[x.id]!;
            const conteudo = (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={x.capa} alt="" className={s.capa} />
                <div className={s.corpo}>
                  <div className={s.nomeLinha}>
                    <h2 className={s.nome}>{x.nome}</h2>
                    <span className={s.papel}>{NOME_PAPEL[papel]}</span>
                  </div>
                  <p className={s.descricao}>{x.descricao}</p>
                  <span className={s.acessar}>
                    Acessar <ArrowRight size={16} />
                  </span>
                </div>
              </>
            );
            return (
              <Link key={x.id} href={x.href} className={s.cartao}>
                {conteudo}
              </Link>
            );
          })}
        </div>
      </main>
    </>
  );
}
