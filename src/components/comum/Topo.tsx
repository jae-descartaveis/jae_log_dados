import { Apps, Compare, Dashboard, DeliveryTruck, DocumentSigned, EventSchedule, Home, Logout, Printer, Return, Settings, Upload, UserAdmin, UserAvatar } from '@carbon/icons-react';
import Link from 'next/link';
import { sair } from '@/app/(auth)/acoes';
import { fmtData } from '@/lib/monitoramento/dados/agregacoes';
import type { Papel, Sistema, UsuarioPortal } from '@/lib/supabase/servidor';
import { Notificacoes } from '@/components/monitoramento/Notificacoes';
import { MenuGrupo } from './MenuGrupo';
import s from './topo.module.css';

const MarcaAoVivo = () => <span className={s.aoVivo} aria-hidden />;

const NOME_PAPEL: Record<Papel, string> = { admin: 'Administrador', operador: 'Operador', leitor: 'Leitor' };

type Secao = 'dashboard' | 'comparativo' | 'aoVivo' | 'importar' | 'sistemas' | 'usuarios' | 'conta' | 'agenda' | 'recebimento' | 'relatorio' | 'parametros' | 'agDashboard' | 'agAoVivo' | 'movimentacao' | 'devolucoes' | 'cpInicio';
type Area = Sistema | 'portal';

const TITULO: Record<Area, string> = { monitoramento: 'Monitoramento', agendamento: 'Agendamento', compras: 'Compras', portal: 'Sistemas de Logística JAE' };
const INICIO: Record<Area, string> = { monitoramento: '/dashboard', agendamento: '/agendamento', compras: '/compras', portal: '/inicio' };

interface Item {
  id: Secao;
  href: string;
  rotulo: string;
  Icone: typeof Dashboard;
  visivel: boolean;
  /** Fica do lado direito da barra, ao lado do perfil (Dashboard e Ao vivo do Agendamento, 26/11/2026). */
  direita?: boolean;
  /** Itens com o mesmo grupo viram um menu suspenso com esse nome (04/12/2026). */
  grupo?: string;
}

/** Itens da esquerda em ordem; os de um mesmo grupo ficam juntos, no lugar do primeiro deles. */
function agrupar(itens: Item[]): (Item | { grupo: string; itens: Item[] })[] {
  const saida: (Item | { grupo: string; itens: Item[] })[] = [];
  for (const i of itens) {
    if (!i.grupo) saida.push(i);
    else {
      const g = saida.find((x): x is { grupo: string; itens: Item[] } => 'itens' in x && x.grupo === i.grupo);
      if (g) g.itens.push(i);
      else saida.push({ grupo: i.grupo, itens: [i] });
    }
  }
  return saida;
}

function itensDe(area: Area, usuario: UsuarioPortal): Item[] {
  const papel = area === 'portal' ? null : usuario.papeis[area];
  if (area === 'monitoramento')
    return [
      { id: 'dashboard', href: '/dashboard', rotulo: 'Dashboard', Icone: Dashboard, visivel: true },
      { id: 'comparativo', href: '/comparativo', rotulo: 'Comparativo', Icone: Compare, visivel: true },
      { id: 'aoVivo', href: '/ao-vivo', rotulo: 'Ao vivo', Icone: MarcaAoVivo as unknown as typeof Dashboard, visivel: true },
      { id: 'importar', href: '/importar', rotulo: 'Importar', Icone: Upload, visivel: papel === 'admin' || papel === 'operador' },
    ];
  if (area === 'agendamento')
    return [
      { id: 'agDashboard', href: '/agendamento/dashboard', rotulo: 'Dashboard', Icone: Dashboard, visivel: true, direita: true },
      // Barra organizada em 04/12/2026: operação do dia solta; documentos num menu "Relatórios".
      { id: 'agenda', href: '/agendamento', rotulo: 'Agenda', Icone: EventSchedule, visivel: true },
      { id: 'agAoVivo', href: '/agendamento/ao-vivo', rotulo: 'Ao vivo', Icone: MarcaAoVivo as unknown as typeof Dashboard, visivel: true, direita: true },
      { id: 'recebimento', href: '/agendamento/recebimento', rotulo: 'Recebimento', Icone: DeliveryTruck, visivel: true },
      { id: 'devolucoes', href: '/agendamento/devolucoes', rotulo: 'Devoluções', Icone: Return, visivel: papel === 'admin' || papel === 'operador' },
      { id: 'relatorio', href: '/agendamento/relatorio', rotulo: 'Agendamento diário', Icone: Printer, visivel: true, grupo: 'Relatórios' },
      { id: 'movimentacao', href: '/agendamento/movimentacao', rotulo: 'Relatório de movimentação', Icone: DocumentSigned, visivel: true, grupo: 'Relatórios' },
      { id: 'parametros', href: '/agendamento/parametros', rotulo: 'Parâmetros', Icone: Settings, visivel: papel === 'admin' },
    ];
  // Compras (04/12/2026): módulo em estruturação; as telas entram aqui conforme forem definidas.
  if (area === 'compras') return [{ id: 'cpInicio', href: '/compras', rotulo: 'Início', Icone: Home, visivel: true }];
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
  const legenda = papel ? NOME_PAPEL[papel] : usuario.administrador ? 'Administrador' : 'Usuário';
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
          {agrupar(itensDe(sistema, usuario).filter((i) => i.visivel && !i.direita)).map((x) =>
            'itens' in x ? (
              <MenuGrupo key={x.grupo} rotulo={x.grupo} ativo={x.itens.some((i) => i.id === ativo)}>
                {x.itens.map((i) => (
                  <Link key={i.id} href={i.href} className={s.opcaoGrupo} aria-current={ativo === i.id ? 'page' : undefined}>
                    <i.Icone size={16} /> {i.rotulo}
                  </Link>
                ))}
              </MenuGrupo>
            ) : (
              <Link key={x.id} href={x.href} className={s.link} aria-current={ativo === x.id ? 'page' : undefined}>
                <x.Icone size={16} /> {x.rotulo}
              </Link>
            ),
          )}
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
        <Link href="/conta" className={s.usuario} aria-current={ativo === 'conta' ? 'page' : undefined} title="Minha conta">
          <UserAvatar size={20} />
          <span className={s.usuarioNome}>
            {usuario.nome}
            <span className={s.sub}>{legenda}</span>
          </span>
        </Link>
        {/* Com mais de um sistema liberado (25/11/2026), Sair abre duas opções: voltar ao menu de sistemas ou desconectar.
            Com um só, /inicio voltaria direto para ele, então Sair desconecta direto. */}
        {sistema !== 'portal' && Object.values(usuario.papeis).filter(Boolean).length > 1 ? (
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
