'use client';

import { Add, Close, Edit, Password, UserFollow, WarningAlt } from '@carbon/icons-react';
import { useActionState, useEffect, useMemo, useState } from 'react';
import m from '@/components/comum/painel.module.css';
import { NOME_SETOR, SETORES, type Setor } from '@/lib/comum/setores';
import type { Papel } from '@/lib/supabase/servidor';
import type { OpcaoVisao } from '@/lib/vendas/visao';
import { alterarPapel, alterarSetor, alterarVisaoVendas, atualizarUsuario, criarUsuario, definirSenha, type PapelAgendamento, type Resposta } from './acoes';
import s from './usuarios.module.css';

export interface LinhaUsuario {
  id: string;
  email: string;
  nome: string | null;
  /** Papel em cada sistema; null = sem acesso. */
  monitoramento: Papel | null;
  /** 'fiscal' = Operador + Fiscal (assina o Relatório de Movimentação). */
  agendamento: PapelAgendamento | null;
  compras: Papel | null;
  estoque: Papel | null;
  fiscal: Papel | null;
  /** Cadastro de Clientes: admin = Cadastro, operador = Vendedor, leitor = Consulta. */
  clientes: Papel | null;
  vendas: Papel | null;
  /** BI Vendas: só leitor (consulta) ou sem acesso. */
  bi: Papel | null;
  /** Vendas: 'todas', 'gerencia:<nome>' ou 'supervisao:<nome>'; null = nenhuma tela. */
  visaoVendas: string | null;
  /** Setor de origem da conta (só informativo). */
  setor: Setor | null;
  /** Gerencia usuários. */
  administrador: boolean;
  ativo: boolean | null; // null = conta sem perfil
  ultimoAcesso: string | null;
  criadoEm: string;
}

const NOME_PAPEL: Record<PapelAgendamento, string> = { admin: 'Administrador', operador: 'Operador', fiscal: 'Operador + Fiscal', leitor: 'Leitor' };
/** No Cadastro de Clientes (11/12/2026) o papel tem o nome do perfil do módulo. */
const PERFIL_CLIENTES: Partial<Record<PapelAgendamento, string>> = { admin: 'Cadastro', operador: 'Vendedor', leitor: 'Consulta' };
const nomePapel = (sis: SistemaTela, p: PapelAgendamento) => (sis === 'clientes' ? (PERFIL_CLIENTES[p] ?? NOME_PAPEL[p]) : NOME_PAPEL[p]);
/** Opções de cada sistema: o Agendamento tem também Operador + Fiscal (04/12/2026). */
type SistemaTela = 'monitoramento' | 'agendamento' | 'compras' | 'estoque' | 'fiscal' | 'clientes' | 'vendas' | 'bi';
const SISTEMAS_TELA: SistemaTela[] = ['monitoramento', 'agendamento', 'compras', 'estoque', 'fiscal', 'clientes', 'vendas', 'bi'];
const NOME_SISTEMA: Record<SistemaTela, string> = { monitoramento: 'Monitoramento', agendamento: 'Agendamento', compras: 'Compras', estoque: 'Estoque', fiscal: 'Fiscal', clientes: 'Cadastro de Clientes', vendas: 'Vendas', bi: 'BI Vendas' };

const rotuloVisao = (v: string | null, opcoes: OpcaoVisao[]) =>
  !v ? '-' : (opcoes.find((o) => o.valor === v)?.rotulo ?? v.replace(/^gerencia:/, 'Gerência ').replace(/^supervisao:/, 'Supervisão '));
const OPCOES: Record<SistemaTela, PapelAgendamento[]> = {
  monitoramento: ['leitor', 'operador', 'admin'],
  compras: ['leitor', 'operador', 'admin'],
  estoque: ['leitor', 'operador', 'admin'],
  fiscal: ['leitor', 'operador', 'admin'],
  clientes: ['leitor', 'operador', 'admin'],
  vendas: ['leitor', 'operador', 'admin'],
  bi: ['leitor'],
  agendamento: ['leitor', 'operador', 'fiscal', 'admin'],
};
const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca');

function Situacao({ u }: { u: LinhaUsuario }) {
  if (u.ativo === null) return <span className={s.situacao} data-tipo="sem">SEM PERFIL</span>;
  return u.ativo ? <span className={s.situacao} data-tipo="ativo">ATIVO</span> : <span className={s.situacao} data-tipo="inativo">INATIVO</span>;
}

type ColunaId = 'nome' | 'setor' | 'monitoramento' | 'agendamento' | 'compras' | 'estoque' | 'fiscal' | 'clientes' | 'vendas' | 'bi' | 'visaoVendas' | 'administrador' | 'situacao' | 'ultimoAcesso' | 'criadoEm';
const COLUNAS: { id: ColunaId; rotulo: string }[] = [
  { id: 'nome', rotulo: 'Nome · e-mail' },
  { id: 'setor', rotulo: 'Setor' },
  { id: 'monitoramento', rotulo: 'Monitoramento' },
  { id: 'agendamento', rotulo: 'Agendamento' },
  { id: 'compras', rotulo: 'Compras' },
  { id: 'estoque', rotulo: 'Estoque' },
  { id: 'fiscal', rotulo: 'Fiscal' },
  { id: 'clientes', rotulo: 'Clientes' },
  { id: 'vendas', rotulo: 'Vendas' },
  { id: 'bi', rotulo: 'BI Vendas' },
  { id: 'visaoVendas', rotulo: 'Visão Vendas' },
  { id: 'administrador', rotulo: 'Usuários' },
  { id: 'situacao', rotulo: 'Situação' },
  { id: 'ultimoAcesso', rotulo: 'Último acesso' },
  { id: 'criadoEm', rotulo: 'Criado em' },
];
/** Ordem das permissões ao ordenar: sem acesso ("-") primeiro, depois leitor, operador, administrador. */
const PESO_PAPEL = (p: PapelAgendamento | null) => (p ? { leitor: 1, operador: 2, fiscal: 2.5, admin: 3 }[p] : 0);
const PESO_SITUACAO = (u: LinhaUsuario) => (u.ativo === null ? 0 : u.ativo ? 2 : 1);
function valorColuna(u: LinhaUsuario, c: ColunaId): string | number {
  switch (c) {
    case 'nome':
      return u.nome ?? u.email;
    case 'setor':
      return u.setor ? NOME_SETOR[u.setor] : '';
    case 'monitoramento':
    case 'agendamento':
    case 'compras':
    case 'estoque':
    case 'fiscal':
    case 'clientes':
    case 'vendas':
    case 'bi':
      return PESO_PAPEL(u.ativo === null ? null : u[c]);
    case 'visaoVendas':
      return u.visaoVendas ?? '';
    case 'administrador':
      return u.administrador ? 1 : 0;
    case 'situacao':
      return PESO_SITUACAO(u);
    case 'ultimoAcesso':
      return u.ultimoAcesso ?? '';
    case 'criadoEm':
      return u.criadoEm;
  }
}

export function GestaoUsuarios({ usuarios: iniciais, meuId, opcoesVisao }: { usuarios: LinhaUsuario[]; meuId: string; opcoesVisao: OpcaoVisao[] }) {
  const [painel, setPainel] = useState<{ modo: 'novo' } | { modo: 'editar'; u: LinhaUsuario } | null>(null);
  // Cópia local para a troca de permissão na própria linha aparecer na hora; volta a seguir o servidor a cada atualização.
  const [usuarios, setUsuarios] = useState(iniciais);
  useEffect(() => setUsuarios(iniciais), [iniciais]);
  const [ordem, setOrdem] = useState<{ col: ColunaId; desc: boolean }>({ col: 'nome', desc: false });
  const [salvando, setSalvando] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const semPerfil = usuarios.filter((u) => u.ativo === null).length;

  // Filtros de busca (16/12/2026): texto (nome ou e-mail), setor, sistema com acesso e situação.
  const [busca, setBusca] = useState('');
  const [fSetor, setFSetor] = useState('');
  const [fSistema, setFSistema] = useState('');
  const [fSituacao, setFSituacao] = useState('');
  const semAcento = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const filtradas = useMemo(() => {
    const q = semAcento(busca.trim());
    return usuarios.filter(
      (u) =>
        (!q || semAcento(`${u.nome ?? ''} ${u.email}`).includes(q)) &&
        (!fSetor || (fSetor === '-' ? !u.setor : u.setor === fSetor)) &&
        (!fSistema || (fSistema === 'usuarios' ? u.administrador : !!u[fSistema as SistemaTela])) &&
        (!fSituacao || (fSituacao === 'ativo' ? u.ativo === true : fSituacao === 'inativo' ? u.ativo === false : u.ativo === null)),
    );
  }, [usuarios, busca, fSetor, fSistema, fSituacao]);
  const filtrando = !!(busca || fSetor || fSistema || fSituacao);

  const ordenadas = useMemo(() => {
    const r = [...filtradas].sort((a, b) => {
      const va = valorColuna(a, ordem.col);
      const vb = valorColuna(b, ordem.col);
      const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'pt-BR');
      // Empate: pelo nome.
      return cmp || (a.nome ?? a.email).localeCompare(b.nome ?? b.email, 'pt-BR');
    });
    return ordem.desc ? r.reverse() : r;
  }, [filtradas, ordem]);

  const trocarPapel = async (u: LinhaUsuario, sis: SistemaTela, papel: PapelAgendamento | null) => {
    const antes = u[sis];
    setUsuarios((l) => l.map((x) => (x.id === u.id ? { ...x, [sis]: papel } : x)));
    setSalvando(`${u.id}|${sis}`);
    const r = await alterarPapel(u.id, sis, papel);
    setSalvando(null);
    const sistema = NOME_SISTEMA[sis];
    if (r.ok) setMsg({ ok: true, texto: `${u.nome ?? u.email}: ${sistema} agora é ${papel ? nomePapel(sis, papel) : '- (sem acesso)'}.` });
    else {
      setUsuarios((l) => l.map((x) => (x.id === u.id ? { ...x, [sis]: antes } : x)));
      setMsg({ ok: false, texto: `Não foi possível alterar: ${r.erro}` });
    }
  };

  const trocarSetor = async (u: LinhaUsuario, setor: Setor | null) => {
    const antes = u.setor;
    setUsuarios((l) => l.map((x) => (x.id === u.id ? { ...x, setor } : x)));
    setSalvando(`${u.id}|setor`);
    const r = await alterarSetor(u.id, setor);
    setSalvando(null);
    if (r.ok) setMsg({ ok: true, texto: `${u.nome ?? u.email}: setor agora é ${setor ? NOME_SETOR[setor] : '-'}.` });
    else {
      setUsuarios((l) => l.map((x) => (x.id === u.id ? { ...x, setor: antes } : x)));
      setMsg({ ok: false, texto: `Não foi possível alterar: ${r.erro}` });
    }
  };

  const trocarVisao = async (u: LinhaUsuario, visao: string | null) => {
    const antes = u.visaoVendas;
    setUsuarios((l) => l.map((x) => (x.id === u.id ? { ...x, visaoVendas: visao } : x)));
    setSalvando(`${u.id}|visaoVendas`);
    const r = await alterarVisaoVendas(u.id, visao);
    setSalvando(null);
    if (r.ok) setMsg({ ok: true, texto: `${u.nome ?? u.email}: visão no Vendas agora é ${rotuloVisao(visao, opcoesVisao)}.` });
    else {
      setUsuarios((l) => l.map((x) => (x.id === u.id ? { ...x, visaoVendas: antes } : x)));
      setMsg({ ok: false, texto: `Não foi possível alterar: ${r.erro}` });
    }
  };

  return (
    <>
      <div className={s.barra}>
        <span className={s.contagem}>
          {filtrando ? `${filtradas.length} de ` : ''}
          {usuarios.length} conta(s) · {usuarios.filter((u) => u.ativo).length} ativa(s)
          {semPerfil > 0 && ` · ${semPerfil} sem perfil`}
        </span>
        {msg && (
          <span className={s.msgLinha} data-ok={msg.ok}>
            {msg.texto}
          </span>
        )}
        <button className={m.botaoPrim} onClick={() => setPainel({ modo: 'novo' })}>
          <Add size={16} /> Novo usuário
        </button>
      </div>

      {semPerfil > 0 && (
        <div className={s.aviso}>
          <WarningAlt size={16} /> Há conta(s) sem perfil: foram criadas fora desta tela (cadastro aberto no Supabase) e não veem nenhum dado. Libere o
          acesso pelo botão Editar ou feche o cadastro aberto (item 20 da lista).
        </div>
      )}

      <div className={s.filtros}>
        <label>
          <span className="rotulo">Buscar</span>
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou e-mail" />
        </label>
        <label>
          <span className="rotulo">Setor</span>
          <select value={fSetor} onChange={(e) => setFSetor(e.target.value)}>
            <option value="">Todos</option>
            {SETORES.map((x) => (
              <option key={x} value={x}>
                {NOME_SETOR[x]}
              </option>
            ))}
            <option value="-">Sem setor</option>
          </select>
        </label>
        <label>
          <span className="rotulo">Com acesso a</span>
          <select value={fSistema} onChange={(e) => setFSistema(e.target.value)}>
            <option value="">Qualquer sistema</option>
            {SISTEMAS_TELA.map((x) => (
              <option key={x} value={x}>
                {NOME_SISTEMA[x]}
              </option>
            ))}
            <option value="usuarios">Tela Usuários</option>
          </select>
        </label>
        <label>
          <span className="rotulo">Situação</span>
          <select value={fSituacao} onChange={(e) => setFSituacao(e.target.value)}>
            <option value="">Todas</option>
            <option value="ativo">Ativo</option>
            <option value="inativo">Inativo</option>
            <option value="sem">Sem perfil</option>
          </select>
        </label>
        {filtrando && (
          <button
            type="button"
            className={s.acao}
            onClick={() => {
              setBusca('');
              setFSetor('');
              setFSistema('');
              setFSituacao('');
            }}
          >
            Limpar filtros
          </button>
        )}
      </div>

      <div className={s.tabelaCaixa}>
        <table className={s.tabela}>
          <thead>
            <tr>
              {COLUNAS.map((c) => (
                <th
                  key={c.id}
                  className={s.ordenavel}
                  onClick={() => setOrdem((o) => ({ col: c.id, desc: o.col === c.id ? !o.desc : c.id === 'ultimoAcesso' || c.id === 'criadoEm' }))}
                  aria-sort={ordem.col === c.id ? (ordem.desc ? 'descending' : 'ascending') : 'none'}
                >
                  {c.rotulo}
                  {ordem.col === c.id ? (ordem.desc ? ' ↓' : ' ↑') : ''}
                </th>
              ))}
              <th aria-label="Ações"></th>
            </tr>
          </thead>
          <tbody>
            {!ordenadas.length && (
              <tr>
                <td colSpan={COLUNAS.length + 1} className={s.vazio}>
                  Nenhum usuário com esses filtros.
                </td>
              </tr>
            )}
            {ordenadas.map((u) => (
              <tr key={u.id} data-inativo={u.ativo === false}>
                <td className={s.quem}>
                  <span>
                    {u.nome ?? '-'}
                    {u.id === meuId && <span className={s.voce}>você</span>}
                  </span>
                  <span className={`mono ${s.email}`} title={u.email}>
                    {u.email}
                  </span>
                </td>
                <td>
                  {u.ativo === null ? (
                    '-'
                  ) : (
                    <select
                      className={s.papelLinha}
                      value={u.setor ?? ''}
                      disabled={salvando === `${u.id}|setor`}
                      onChange={(e) => trocarSetor(u, (e.target.value || null) as Setor | null)}
                      aria-label={`Setor de ${u.nome ?? u.email}`}
                    >
                      <option value="">-</option>
                      {SETORES.map((x) => (
                        <option key={x} value={x}>
                          {NOME_SETOR[x]}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
                {SISTEMAS_TELA.map((sis) => (
                  <td key={sis}>
                    {u.ativo === null ? (
                      '-'
                    ) : (
                      <select
                        className={s.papelLinha}
                        value={u[sis] ?? ''}
                        disabled={salvando === `${u.id}|${sis}`}
                        onChange={(e) => trocarPapel(u, sis, (e.target.value || null) as PapelAgendamento | null)}
                        aria-label={`Permissão de ${u.nome ?? u.email} no ${NOME_SISTEMA[sis]}`}
                      >
                        <option value="">-</option>
                        {OPCOES[sis].map((p) => (
                          <option key={p} value={p}>
                            {nomePapel(sis, p)}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                ))}
                <td>
                  {u.ativo === null || !u.vendas ? (
                    '-'
                  ) : (
                    <SeletorVisao
                      className={s.papelLinha}
                      valor={u.visaoVendas}
                      opcoes={opcoesVisao}
                      disabled={salvando === `${u.id}|visaoVendas`}
                      onChange={(v) => trocarVisao(u, v)}
                      aria-label={`Visão de ${u.nome ?? u.email} no Vendas`}
                    />
                  )}
                </td>
                <td>{u.administrador ? 'Administrador' : '-'}</td>
                <td>
                  <Situacao u={u} />
                </td>
                <td>{dataHora(u.ultimoAcesso)}</td>
                <td>{dataHora(u.criadoEm)}</td>
                <td>
                  <button className={s.acao} onClick={() => setPainel({ modo: 'editar', u })}>
                    {u.ativo === null ? <UserFollow size={16} /> : <Edit size={16} />} {u.ativo === null ? 'Liberar' : 'Editar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {painel && (
        <div className={m.fundo} onMouseDown={(e) => e.target === e.currentTarget && setPainel(null)}>
          <aside className={m.painel} role="dialog" aria-modal="true">
            <header className={m.cab}>
              <h2>{painel.modo === 'novo' ? 'Novo usuário' : painel.u.ativo === null ? 'Liberar acesso' : 'Editar usuário'}</h2>
              <button className={m.fechar} onClick={() => setPainel(null)} aria-label="Fechar">
                <Close size={20} />
              </button>
            </header>
            {painel.modo === 'novo' ? <FormNovo opcoesVisao={opcoesVisao} /> : <FormEditar u={painel.u} eu={painel.u.id === meuId} opcoesVisao={opcoesVisao} />}
          </aside>
        </div>
      )}
    </>
  );
}

/**
 * Senha escolhida pelo administrador (26/11/2026: não há mais senha provisória de primeiro acesso).
 * `form` liga os campos a outro formulário (na edição, a senha tem formulário próprio).
 */
function CamposSenha({ form, rotulo }: { form?: string; rotulo: string }) {
  const [ver, setVer] = useState(false);
  return (
    <fieldset className={s.acessos} style={{ alignSelf: 'stretch' }}>
      <legend className="rotulo">{rotulo}</legend>
      <label>
        <span className="rotulo">Senha (mínimo 8 caracteres)</span>
        <input name="senha" type={ver ? 'text' : 'password'} form={form} minLength={8} autoComplete="new-password" />
      </label>
      <label>
        <span className="rotulo">Repetir a senha</span>
        <input name="confirmar" type={ver ? 'text' : 'password'} form={form} minLength={8} autoComplete="new-password" />
      </label>
      <label className={m.check}>
        <input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} />
        Mostrar a senha
      </label>
    </fieldset>
  );
}

function Retorno({ r }: { r: Resposta | null }) {
  if (!r) return null;
  if (!r.ok)
    return (
      <div className={m.erro}>
        <WarningAlt size={16} /> {r.erro}
      </div>
    );
  return (
    <>
      <div className={s.ok}>{r.mensagem}</div>
    </>
  );
}

const DESCRICAO: Record<SistemaTela, Partial<Record<PapelAgendamento, string>>> = {
  monitoramento: {
    leitor: 'Leitor: vê dashboards e relatórios',
    operador: 'Operador: também importa planilhas',
    admin: 'Administrador: também gerencia cadastros',
  },
  agendamento: {
    leitor: 'Leitor: consulta agendamentos',
    operador: 'Operador: também cria e altera agendamentos',
    fiscal: 'Operador + Fiscal: também assina o Relatório de movimentação',
    admin: 'Administrador: também gerencia cadastros',
  },
  compras: {
    leitor: 'Leitor: consulta',
    operador: 'Operador: também lança e altera dados',
    admin: 'Administrador: também gerencia cadastros',
  },
  estoque: {
    leitor: 'Leitor: consulta o endereçamento',
    operador: 'Operador: também cria, edita e apaga endereços',
    admin: 'Administrador: também importa a planilha do galpão',
  },
  fiscal: {
    leitor: 'Leitor: consulta devoluções e relatórios',
    operador: 'Operador: também libera devoluções e assina o Relatório de movimentação',
    admin: 'Administrador: o mesmo que o operador',
  },
  clientes: {
    leitor: 'Consulta: gerência e diretoria, vê tudo e o painel, só comenta',
    operador: 'Vendedor: abre solicitações e acompanha as próprias',
    admin: 'Cadastro: setor de cadastro, analisa, aprova e define o limite',
  },
  vendas: {
    leitor: 'Leitor: consulta os painéis da sua visão',
    operador: 'Operador: também ajusta as metas',
    admin: 'Administrador: vê tudo e gerencia equipes, metas, Chamex e dias úteis',
  },
  bi: {
    leitor: 'Leitor: consulta o BI com as vendas da empresa inteira',
  },
};

/** Lista de visões do Vendas; mantém o valor gravado mesmo se a equipe saiu da planilha. */
function SeletorVisao({
  valor,
  opcoes,
  onChange,
  name,
  ...resto
}: { valor: string | null; opcoes: OpcaoVisao[]; onChange?: (v: string | null) => void; name?: string; className?: string; disabled?: boolean; 'aria-label'?: string }) {
  const lista = valor && !opcoes.some((o) => o.valor === valor) ? [...opcoes, { valor, rotulo: rotuloVisao(valor, []) }] : opcoes;
  return (
    <select
      {...resto}
      name={name}
      {...(onChange ? { value: valor ?? '', onChange: (e) => onChange(e.target.value || null) } : { defaultValue: valor ?? '' })}
    >
      <option value="">- (nenhuma tela)</option>
      {lista.map((o) => (
        <option key={o.valor} value={o.valor}>
          {o.rotulo}
        </option>
      ))}
    </select>
  );
}

/** Acesso aos sistemas e à tela de Usuários. */
function CamposAcesso({ u, eu, opcoesVisao }: { u?: LinhaUsuario; eu?: boolean; opcoesVisao: OpcaoVisao[] }) {
  return (
    <fieldset className={s.acessos}>
      <legend className="rotulo">Acesso aos sistemas</legend>
      <label>
        <span className="rotulo">Setor</span>
        <select name="setor" defaultValue={u?.setor ?? ''}>
          <option value="">- (sem setor)</option>
          {SETORES.map((x) => (
            <option key={x} value={x}>
              {NOME_SETOR[x]}
            </option>
          ))}
        </select>
        <span className={m.dica}>Setor de origem da conta. Só informativo: não muda o acesso.</span>
      </label>
      {SISTEMAS_TELA.map((sis) => (
        <label key={sis}>
          <span className="rotulo">{NOME_SISTEMA[sis]}</span>
          <select name={sis} defaultValue={u ? (u[sis] ?? '') : sis === 'monitoramento' ? 'leitor' : ''}>
            <option value="">- (sem acesso)</option>
            {OPCOES[sis].map((p) => (
              <option key={p} value={p}>
                {DESCRICAO[sis][p]}
              </option>
            ))}
          </select>
        </label>
      ))}
      <label>
        <span className="rotulo">Visão no Vendas</span>
        <SeletorVisao name="vendas_visao" valor={u?.visaoVendas ?? null} opcoes={opcoesVisao} />
        <span className={m.dica}>
          Supervisora e gerente veem só a própria tela; Todas as telas abre o painel completo. Administrador do Vendas e administrador de usuários veem
          tudo.
        </span>
      </label>
      <label className={m.check}>
        <input type="checkbox" name="administrador" defaultChecked={u?.administrador ?? false} disabled={eu} />
        Administrador de usuários
        <span className={m.dica}>Acessa a tela Usuários e define o acesso de cada pessoa aos sistemas.</span>
      </label>
      {eu && <input type="hidden" name="administrador" value="on" />}
    </fieldset>
  );
}

function FormNovo({ opcoesVisao }: { opcoesVisao: OpcaoVisao[] }) {
  const [r, acao, enviando] = useActionState(criarUsuario, null);
  const criado = r?.ok;
  return (
    <form action={acao} className={s.form}>
      <div className={`${m.corpo} ${m.campos}`}>
        {!criado && (
          <>
            <label>
              <span className="rotulo">Nome</span>
              <input name="nome" required minLength={2} autoFocus />
            </label>
            <label>
              <span className="rotulo">E-mail</span>
              <input name="email" type="email" required />
            </label>
            <CamposAcesso opcoesVisao={opcoesVisao} />
            <CamposSenha rotulo="Senha de acesso" />
            <p className={m.dica}>A pessoa já entra com esta senha; pode trocar depois em Minha conta.</p>
          </>
        )}
        <Retorno r={r} />
      </div>
      {!criado && (
        <footer className={m.rodape}>
          <div className={m.botoes}>
            <button className={m.botaoPrim} disabled={enviando}>
              <Add size={16} /> {enviando ? 'Criando...' : 'Criar usuário'}
            </button>
          </div>
        </footer>
      )}
    </form>
  );
}

function FormEditar({ u, eu, opcoesVisao }: { u: LinhaUsuario; eu: boolean; opcoesVisao: OpcaoVisao[] }) {
  const [r, acao, enviando] = useActionState(atualizarUsuario, null);
  const [rs, acaoSenha, definindo] = useActionState(definirSenha, null);

  return (
    <div className={s.form}>
      <form action={acao} className={`${m.corpo} ${m.campos}`} id="form-editar">
        <input type="hidden" name="id" value={u.id} />
        <p className="mono" style={{ fontSize: 13 }}>{u.email}</p>
        <label>
          <span className="rotulo">Nome</span>
          <input name="nome" defaultValue={u.nome ?? ''} required minLength={2} />
        </label>
        <CamposAcesso u={u} eu={eu} opcoesVisao={opcoesVisao} />
        <label className={m.check}>
          <input type="checkbox" name="ativo" defaultChecked={u.ativo !== false} disabled={eu} />
          Acesso ativo
          <span className={m.dica}>Desmarcado: a pessoa continua com a conta, mas não vê nenhum dado.</span>
        </label>
        {eu && <input type="hidden" name="ativo" value="on" />}
        {eu && <p className={m.dica}>Você não pode tirar de si mesmo a administração de usuários nem se desativar.</p>}
        <Retorno r={r} />

        {u.ativo !== null && (
          <section className={s.secaoSenha}>
            <CamposSenha form="form-senha" rotulo="Nova senha" />
            <p className={m.dica}>Define uma nova senha para {u.nome ?? u.email}; a atual deixa de funcionar na hora.</p>
            <button type="submit" form="form-senha" className={m.botao} disabled={definindo}>
              <Password size={16} /> {definindo ? 'Definindo...' : 'Definir nova senha'}
            </button>
            <Retorno r={rs} />
          </section>
        )}
      </form>
      <form action={acaoSenha} id="form-senha" hidden>
        <input type="hidden" name="id" value={u.id} />
      </form>
      <footer className={m.rodape}>
        <div className={m.botoes}>
          <button type="submit" form="form-editar" className={m.botaoPrim} disabled={enviando}>
            {enviando ? 'Salvando...' : u.ativo === null ? 'Liberar acesso' : 'Salvar alterações'}
          </button>
        </div>
      </footer>
    </div>
  );
}
