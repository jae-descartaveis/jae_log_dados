import { Add, Apps, Archive, Email, ChartLine, Box, Compare, DataTable, Dashboard, DeliveryTruck, DocumentSigned, EventSchedule, Layers, Logout, Printer, Return, Search, Settings, Upload, UserAdmin, UserAvatar, WarningAlt } from '@carbon/icons-react';
import Link from 'next/link';
import { sair } from '@/app/(auth)/acoes';
import { fmtData } from '@/lib/monitoramento/dados/agregacoes';
import type { Papel, Sistema, UsuarioPortal } from '@/lib/supabase/servidor';
import { NotificacoesAgendamento } from '@/components/agendamento/NotificacoesAgendamento';
import { Notificacoes } from '@/components/monitoramento/Notificacoes';
import s from './topo.module.css';

const MarcaAoVivo = () => <span className={s.aoVivo} aria-hidden />;

const NOME_PAPEL: Record<Papel, string> = { admin: 'Administrador', operador: 'Operador', leitor: 'Leitor' };
const PERFIL_CLIENTES: Record<Papel, string> = { admin: 'Cadastro', operador: 'Vendedor', leitor: 'Consulta' };

type Secao = 'dashboard' | 'comparativo' | 'transportadoras' | 'aoVivo' | 'importar' | 'sistemas' | 'usuarios' | 'conta' | 'agenda' | 'recebimento' | 'relatorio' | 'parametros' | 'agDashboard' | 'agAoVivo' | 'movimentacao' | 'devolucoes' | 'cpInicio' | 'cpCadastro' | 'estPicking' | 'estAereo' | 'estPallets' | 'estAlertas' | 'estConsulta' | 'estDivergencias' | 'estPedidos' | 'fsDevolucoes' | 'fsMovimentacao' | 'fsClientes' | 'cliSolicitacoes' | 'cliNova' | 'cliPainel' | 'cliParametros' | 'cliAgente' | 'cliBoletos' | 'cliArquivo' | 'vdPainel' | 'vdParcial' | 'vdParametros' | 'biPainel';
type Area = Sistema | 'portal';

const TITULO: Record<Area, string> = { monitoramento: 'Monitoramento', agendamento: 'Agendamento', compras: 'Compras', estoque: 'Estoque', fiscal: 'Fiscal', clientes: 'Cadastro de Clientes', vendas: 'Vendas', bi: 'BI Vendas', portal: 'Sistemas de Dados JAE' };
const INICIO: Record<Area, string> = { monitoramento: '/dashboard', agendamento: '/agendamento', compras: '/compras', estoque: '/estoque/picking', fiscal: '/fiscal/devolucoes', clientes: '/clientes', vendas: '/vendas', bi: '/bi', portal: '/inicio' };

interface Item {
  id: Secao;
  href: string;
  rotulo: string;
  Icone: typeof Dashboard;
  visivel: boolean;
  /** Fica do lado direito da barra, ao lado do perfil (Dashboard e Ao vivo do Agendamento, 26/11/2026). */
  direita?: boolean;
  /** Nome completo ao passar o mouse, quando o rótulo da barra é abreviado. */
  titulo?: string;
}

function itensDe(area: Area, usuario: UsuarioPortal): Item[] {
  const papel = area === 'portal' ? null : usuario.papeis[area];
  if (area === 'monitoramento')
    return [
      { id: 'dashboard', href: '/dashboard', rotulo: 'Dashboard', Icone: Dashboard, visivel: true },
      { id: 'comparativo', href: '/comparativo', rotulo: 'Comparativo', Icone: Compare, visivel: true },
      { id: 'transportadoras', href: '/transportadoras', rotulo: 'Transportadoras', titulo: 'Custo por transportadora', Icone: DeliveryTruck, visivel: true },
      { id: 'aoVivo', href: '/ao-vivo', rotulo: 'Ao vivo', Icone: MarcaAoVivo as unknown as typeof Dashboard, visivel: true },
      { id: 'importar', href: '/importar', rotulo: 'Importar', Icone: Upload, visivel: papel === 'admin' || papel === 'operador' },
    ];
  if (area === 'agendamento')
    return [
      { id: 'agDashboard', href: '/agendamento/dashboard', rotulo: 'Dashboard', Icone: Dashboard, visivel: true, direita: true },
      // Todos soltos na barra, rótulos em uma linha (04/12/2026); "Movimentação" abreviado para caber.
      { id: 'agenda', href: '/agendamento', rotulo: 'Agenda', Icone: EventSchedule, visivel: true },
      { id: 'agAoVivo', href: '/agendamento/ao-vivo', rotulo: 'Ao vivo', Icone: MarcaAoVivo as unknown as typeof Dashboard, visivel: true, direita: true },
      { id: 'recebimento', href: '/agendamento/recebimento', rotulo: 'Recebimento', Icone: DeliveryTruck, visivel: true },
      { id: 'devolucoes', href: '/agendamento/devolucoes', rotulo: 'Devoluções', Icone: Return, visivel: papel === 'admin' || papel === 'operador' },
      { id: 'relatorio', href: '/agendamento/relatorio', rotulo: 'Agendamento diário', Icone: Printer, visivel: true },
      { id: 'movimentacao', href: '/agendamento/movimentacao', rotulo: 'Movimentação', titulo: 'Relatório de movimentação', Icone: DocumentSigned, visivel: true },
      { id: 'parametros', href: '/agendamento/parametros', rotulo: 'Parâmetros', Icone: Settings, visivel: papel === 'admin' || papel === 'operador' },
    ];
  // Compras (07/12/2026): painel calculado e importação do cadastro da planilha (operador e administrador).
  if (area === 'compras')
    return [
      { id: 'cpInicio', href: '/compras', rotulo: 'Painel', Icone: Dashboard, visivel: true },
      { id: 'cpCadastro', href: '/compras/cadastro', rotulo: 'Cadastro', Icone: Upload, visivel: papel === 'admin' || papel === 'operador' },
    ];
  // Estoque (09/12/2026): Picking, Aéreo, Mapa de pallets, Alerta de saldo, Consulta e Divergências. A tela Importar saiu
  // (a carga da planilha do galpão continua pelo terminal: npm run estoque-picking).
  if (area === 'estoque')
    return [
      { id: 'estPicking', href: '/estoque/picking', rotulo: 'Picking', Icone: DataTable, visivel: true },
      { id: 'estAereo', href: '/estoque/aereo', rotulo: 'Aéreo', Icone: Layers, visivel: true },
      { id: 'estPallets', href: '/estoque/pallets', rotulo: 'Mapa de pallets', Icone: Box, visivel: true },
      { id: 'estAlertas', href: '/estoque/alertas', rotulo: 'Alerta de saldo', Icone: WarningAlt, visivel: true },
      { id: 'estConsulta', href: '/estoque/consulta', rotulo: 'Consulta', Icone: Search, visivel: true },
      { id: 'estDivergencias', href: '/estoque/divergencias', rotulo: 'Divergências', Icone: Compare, visivel: true },
      // Pedido de venda (15/12/2026): pedidos em separação no WMS, ao vivo (marca do ao vivo).
      { id: 'estPedidos', href: '/estoque/pedidos', rotulo: 'Pedido de venda', Icone: MarcaAoVivo as unknown as typeof Dashboard, visivel: true },
    ];
  // Fiscal (10/12/2026): as tarefas do fiscal que ficavam no Agendamento.
  if (area === 'fiscal')
    return [
      { id: 'fsDevolucoes', href: '/fiscal/devolucoes', rotulo: 'Devoluções', Icone: Return, visivel: true },
      { id: 'fsMovimentacao', href: '/fiscal/movimentacao', rotulo: 'Movimentação', titulo: 'Relatório de movimentação', Icone: DocumentSigned, visivel: true },
      // Cadastro de cliente (17/12/2026): Pessoa e Tipo de contribuinte do SIG antes do setor de cadastro.
      { id: 'fsClientes', href: '/fiscal/clientes', rotulo: 'Cadastro de cliente', Icone: UserAvatar, visivel: true },
    ];
  // Cadastro de Clientes (11/12/2026): admin = Cadastro, operador = Vendedor, leitor = Consulta.
  if (area === 'clientes')
    return [
      { id: 'cliSolicitacoes', href: '/clientes', rotulo: 'Solicitações', Icone: DataTable, visivel: true },
      { id: 'cliNova', href: '/clientes/nova', rotulo: 'Nova solicitação', Icone: Add, visivel: papel === 'admin' || papel === 'operador' },
      { id: 'cliPainel', href: '/clientes/painel', rotulo: 'Painel', Icone: Dashboard, visivel: papel === 'admin' || papel === 'leitor' },
      // Arquivo (0062): só quem aprova (Cadastro) e administradores do portal.
      // Boletos (0082): cadastro e consulta mandam os boletos em aberto ao e-mail do cliente; vendedor não vê.
      { id: 'cliBoletos', href: '/clientes/boletos', rotulo: 'Boletos', Icone: Email, visivel: papel === 'admin' || papel === 'leitor' || usuario.administrador },
      { id: 'cliArquivo', href: '/clientes/arquivo', rotulo: 'Arquivo', Icone: Archive, visivel: papel === 'admin' || usuario.administrador },
      { id: 'cliParametros', href: '/clientes/parametros', rotulo: 'Parâmetros', Icone: Settings, visivel: papel === 'admin' },
      // Agente de crédito (18/12/2026): piloto, comparativo com as analistas e configuração, só administrador do portal.
      { id: 'cliAgente', href: '/clientes/agente', rotulo: 'Agente', Icone: Settings, visivel: usuario.administrador },
    ];
  // Vendas (11/12/2026): Painel do mês faturado, Parcial do dia (pedidos do SIG) e Parâmetros (operador: metas; admin: tudo).
  if (area === 'vendas')
    return [
      { id: 'vdPainel', href: '/vendas', rotulo: 'Painel de Vendas', Icone: Dashboard, visivel: true },
      { id: 'vdParcial', href: '/vendas/parcial', rotulo: 'Parcial do dia', Icone: ChartLine, visivel: true },
      { id: 'vdParametros', href: '/vendas/parametros', rotulo: 'Parâmetros', Icone: Settings, visivel: papel === 'admin' || papel === 'operador' || usuario.administrador },
    ];
  // BI Vendas (17/12/2026): uma tela só; as abas ficam dentro da página do BI.
  if (area === 'bi') return [{ id: 'biPainel', href: '/bi', rotulo: 'Painel', Icone: ChartLine, visivel: true }];
  return [
    { id: 'sistemas', href: '/inicio', rotulo: 'Sistemas', Icone: Apps, visivel: true },
    { id: 'usuarios', href: '/admin/usuarios', rotulo: 'Usuários', Icone: UserAdmin, visivel: usuario.administrador },
  ];
}

/**
 * Barra superior comum a todas as telas logadas (DESIGN.md §6).
 * `sistema` define o menu: Monitoramento (padrão), Agendamento ou o portal (escolha de sistema, Usuários, Minha conta).
 */
export function Topo({
  usuario,
  ativo,
  dataPainel,
  sistema = 'monitoramento',
}: {
  usuario: UsuarioPortal;
  ativo: Secao;
  dataPainel?: string;
  sistema?: Area;
}) {
  const papel = sistema === 'portal' ? null : usuario.papeis[sistema];
  // Com um só sistema liberado (e sem ser administrador) não há menu de sistemas: a tela Sistemas entra direto nele.
  const umSo = !usuario.administrador && Object.values(usuario.papeis).filter(Boolean).length <= 1;
  // No Cadastro de Clientes o papel aparece com o nome do perfil do módulo.
  const legenda = papel && sistema === 'clientes' ? PERFIL_CLIENTES[papel] : papel ? NOME_PAPEL[papel] : usuario.administrador ? 'Administrador' : 'Usuário';
  return (
    <header className={s.topo} data-nao-imprimir>
      <div className={s.marca}>
        <Link href={INICIO[sistema]}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marca/logo-provisoria.png" alt="JAE Descartáveis" />
        </Link>
        <div className={s.titulo}>
          {TITULO[sistema]}
          {dataPainel && <span className={s.sub}>Data do painel: {fmtData(dataPainel)}</span>}
        </div>
        <nav className={s.nav}>
          {itensDe(sistema, usuario)
            .filter((i) => i.visivel && !i.direita)
            .map((i) => (
              <Link key={i.id} href={i.href} className={s.link} aria-current={ativo === i.id ? 'page' : undefined} title={i.titulo}>
                <i.Icone size={16} /> {i.rotulo}
              </Link>
            ))}
        </nav>
      </div>
      <div className={s.dir}>
        {itensDe(sistema, usuario).some((i) => i.visivel && i.direita) && (
          <nav className={s.navDir}>
            {itensDe(sistema, usuario)
              .filter((i) => i.visivel && i.direita)
              .map((i) => (
                <Link key={i.id} href={i.href} className={s.link} aria-current={ativo === i.id ? 'page' : undefined} title={i.rotulo}>
                  <i.Icone size={16} /> <span className={s.sairTexto}>{i.rotulo}</span>
                </Link>
              ))}
          </nav>
        )}
        {sistema === 'monitoramento' && <Notificacoes usuarioId={usuario.id} />}
        {/* Sino do Agendamento (07/12/2026): avisos gravados no banco (ex.: devolução liberada, para os operadores). */}
        {sistema === 'agendamento' && (papel === 'operador' || papel === 'admin') && <NotificacoesAgendamento />}
        {/* Sino do Fiscal (10/12/2026): devolução nova para avaliar e liberar. */}
        {sistema === 'fiscal' && (papel === 'operador' || papel === 'admin') && <NotificacoesAgendamento sistema="fiscal" />}
        {/* Cadastro de Clientes (14/12/2026, 0063): cadastro recebe as novas e as respostas; vendedora, andamento e decisão. */}
        {sistema === 'clientes' && (papel === 'operador' || papel === 'admin') && <NotificacoesAgendamento sistema="clientes" />}
        <Link href="/conta" className={s.usuario} aria-current={ativo === 'conta' ? 'page' : undefined} title="Minha conta">
          <UserAvatar size={20} />
          <span className={s.usuarioNome}>
            {usuario.nome}
            <span className={s.sub}>{legenda}</span>
          </span>
        </Link>
        {/* Dentro de um sistema, Sair abre duas opções: voltar ao menu de sistemas ou desconectar. Desde 16/12/2026, quem tem um
            só sistema liberado não tem menu de sistemas (a tela Sistemas entra direto nele): Sair desconecta. */}
        {sistema !== 'portal' && !umSo ? (
          <details className={s.menuSair}>
            <summary className={s.sair}>
              <Logout size={16} /> <span className={s.sairTexto}>Sair</span>
            </summary>
            <div className={s.opcoesSair}>
              <Link href="/inicio">
                <Apps size={16} /> Menu de sistemas
              </Link>
              <form action={sair}>
                <button type="submit">
                  <Logout size={16} /> Desconectar
                </button>
              </form>
            </div>
          </details>
        ) : (
          <form action={sair}>
            <button type="submit" className={s.sair}>
              <Logout size={16} /> <span className={s.sairTexto}>Sair</span>
            </button>
          </form>
        )}
      </div>
    </header>
  );
}
