import { ArrowRight, Locked } from '@carbon/icons-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Topo } from '@/components/comum/Topo';
import { usuarioPortal, type Papel, type Sistema } from '@/lib/supabase/servidor';
import { CartaoBloqueado } from './CartaoBloqueado';
import s from './inicio.module.css';

export const dynamic = 'force-dynamic';

const NOME_PAPEL: Record<Papel, string> = { admin: 'Administrador', operador: 'Operador', leitor: 'Leitor' };

// Ordem do grid (09/12/2026): Monitoramento, Estoque, Agendamento; embaixo Compras, Fiscal (10/12/2026) e Cadastro de Clientes (11/12/2026).
// capa null = ainda sem ilustração: mostra uma capa provisória com o nome do sistema.
const SISTEMAS: { id: Sistema; nome: string; descricao: string; href: string; capa: string | null }[] = [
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
    capa: null,
  },
];

/**
 * Tela logo depois do login. Desde 10/12/2026 mostra todos os sistemas para todo mundo: os liberados abrem; os outros
 * têm cadeado no botão Acessar e, ao clicar, avisam que o perfil não tem acesso (o acesso é dado na tela Usuários).
 */
export default async function PaginaInicio() {
  const usuario = await usuarioPortal();
  if (!usuario) redirect('/sem-acesso');
  const algum = SISTEMAS.some((x) => usuario.papeis[x.id]);

  return (
    <>
      <Topo usuario={usuario} ativo="sistemas" sistema="portal" />
      <main className={s.pagina}>
        <h1 className={s.titulo}>Sistemas de Logística JAE</h1>
        <p className={s.sub}>Escolha o sistema que deseja acessar.</p>
        {!algum && <div className={s.vazio}>Nenhum sistema liberado para o seu usuário. Peça ao administrador para liberar o acesso.</div>}
        <div className={s.grade}>
          {SISTEMAS.map((x) => {
            const papel = usuario.papeis[x.id];
            const conteudo = (
              <>
                {x.capa ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={x.capa} alt="" className={s.capa} />
                ) : (
                  <div className={`${s.capa} ${s.capaProvisoria}`} aria-hidden>
                    {x.nome}
                  </div>
                )}
                <div className={s.corpo}>
                  <div className={s.nomeLinha}>
                    <h2 className={s.nome}>{x.nome}</h2>
                    <span className={s.papel}>{papel ? NOME_PAPEL[papel] : 'Sem acesso'}</span>
                  </div>
                  <p className={s.descricao}>{x.descricao}</p>
                  {papel ? (
                    <span className={s.acessar}>
                      Acessar <ArrowRight size={16} />
                    </span>
                  ) : (
                    <span className={s.acessar}>
                      <Locked size={16} /> Acessar
                    </span>
                  )}
                </div>
              </>
            );
            return papel ? (
              <Link key={x.id} href={x.href} className={s.cartao}>
                {conteudo}
              </Link>
            ) : (
              <CartaoBloqueado key={x.id} nome={x.nome}>
                {conteudo}
              </CartaoBloqueado>
            );
          })}
        </div>
      </main>
    </>
  );
}
