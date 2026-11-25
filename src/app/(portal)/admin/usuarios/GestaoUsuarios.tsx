'use client';

import { Add, Close, Copy, Edit, Password, UserFollow, WarningAlt } from '@carbon/icons-react';
import { useActionState, useEffect, useState } from 'react';
import m from '@/components/comum/painel.module.css';
import type { Papel } from '@/lib/supabase/servidor';
import { atualizarUsuario, criarUsuario, gerarNovaSenha, type Resposta } from './acoes';
import s from './usuarios.module.css';

export interface LinhaUsuario {
  id: string;
  email: string;
  nome: string | null;
  /** Papel em cada sistema; null = sem acesso. */
  monitoramento: Papel | null;
  agendamento: Papel | null;
  /** Gerencia usuários. */
  administrador: boolean;
  ativo: boolean | null; // null = conta sem perfil
  ultimoAcesso: string | null;
  criadoEm: string;
}

const NOME_PAPEL: Record<Papel, string> = { admin: 'Administrador', operador: 'Operador', leitor: 'Leitor' };
const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca');

function Situacao({ u }: { u: LinhaUsuario }) {
  if (u.ativo === null) return <span className={s.situacao} data-tipo="sem">SEM PERFIL</span>;
  return u.ativo ? <span className={s.situacao} data-tipo="ativo">ATIVO</span> : <span className={s.situacao} data-tipo="inativo">INATIVO</span>;
}

export function GestaoUsuarios({ usuarios, meuId }: { usuarios: LinhaUsuario[]; meuId: string }) {
  const [painel, setPainel] = useState<{ modo: 'novo' } | { modo: 'editar'; u: LinhaUsuario } | null>(null);
  const semPerfil = usuarios.filter((u) => u.ativo === null).length;

  return (
    <>
      <div className={s.barra}>
        <span className={s.contagem}>
          {usuarios.length} conta(s) · {usuarios.filter((u) => u.ativo).length} ativa(s)
          {semPerfil > 0 && ` · ${semPerfil} sem perfil`}
        </span>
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

      <div className={s.tabelaCaixa}>
        <table className={s.tabela}>
          <thead>
            <tr>
              <th>Nome</th>
              <th>E-mail</th>
              <th>Monitoramento</th>
              <th>Agendamento</th>
              <th>Usuários</th>
              <th>Situação</th>
              <th>Último acesso</th>
              <th>Criado em</th>
              <th aria-label="Ações"></th>
            </tr>
          </thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id} data-inativo={u.ativo === false}>
                <td>
                  {u.nome ?? '—'}
                  {u.id === meuId && <span className={s.voce}>você</span>}
                </td>
                <td className="mono">{u.email}</td>
                <td>{u.ativo !== null && u.monitoramento ? NOME_PAPEL[u.monitoramento] : 'Sem acesso'}</td>
                <td>{u.ativo !== null && u.agendamento ? NOME_PAPEL[u.agendamento] : 'Sem acesso'}</td>
                <td>{u.administrador ? 'Administrador' : '—'}</td>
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
            {painel.modo === 'novo' ? <FormNovo /> : <FormEditar u={painel.u} eu={painel.u.id === meuId} />}
          </aside>
        </div>
      )}
    </>
  );
}

function SenhaGerada({ senha }: { senha: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className={s.senha}>
      <span className="rotulo">Senha provisória</span>
      <div className={s.senhaLinha}>
        <code className="mono">{senha}</code>
        <button
          type="button"
          className={m.botao}
          onClick={() => {
            navigator.clipboard.writeText(senha);
            setCopiado(true);
          }}
        >
          <Copy size={16} /> {copiado ? 'Copiada' : 'Copiar'}
        </button>
      </div>
      <p className={m.dica}>
        Anote agora: ela não será mostrada de novo. Envie ao usuário por um canal privado e peça para trocar em <strong>Minha conta</strong> no primeiro acesso.
      </p>
    </div>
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
      {r.senha && <SenhaGerada senha={r.senha} />}
    </>
  );
}

const DESCRICAO: Record<'monitoramento' | 'agendamento', Record<Papel, string>> = {
  monitoramento: {
    leitor: 'Leitor: vê dashboards e relatórios',
    operador: 'Operador: também importa planilhas',
    admin: 'Administrador: também gerencia cadastros',
  },
  agendamento: {
    leitor: 'Leitor: consulta agendamentos',
    operador: 'Operador: também cria e altera agendamentos',
    admin: 'Administrador: também gerencia cadastros',
  },
};

/** Acesso aos sistemas e à tela de Usuários. */
function CamposAcesso({ u, eu }: { u?: LinhaUsuario; eu?: boolean }) {
  return (
    <fieldset className={s.acessos}>
      <legend className="rotulo">Acesso aos sistemas</legend>
      {(['monitoramento', 'agendamento'] as const).map((sis) => (
        <label key={sis}>
          <span className="rotulo">{sis === 'monitoramento' ? 'Monitoramento' : 'Agendamento'}</span>
          <select name={sis} defaultValue={u ? (u[sis] ?? '') : sis === 'monitoramento' ? 'leitor' : ''}>
            <option value="">Sem acesso</option>
            {(['leitor', 'operador', 'admin'] as const).map((p) => (
              <option key={p} value={p}>
                {DESCRICAO[sis][p]}
              </option>
            ))}
          </select>
        </label>
      ))}
      <label className={m.check}>
        <input type="checkbox" name="administrador" defaultChecked={u?.administrador ?? false} disabled={eu} />
        Administrador de usuários
        <span className={m.dica}>Acessa a tela Usuários e define o acesso de cada pessoa aos sistemas.</span>
      </label>
      {eu && <input type="hidden" name="administrador" value="on" />}
    </fieldset>
  );
}

function FormNovo() {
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
            <CamposAcesso />
            <p className={m.dica}>O sistema gera uma senha provisória, que aparece uma única vez depois de criar.</p>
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

function FormEditar({ u, eu }: { u: LinhaUsuario; eu: boolean }) {
  const [r, acao, enviando] = useActionState(atualizarUsuario, null);
  const [rs, acaoSenha, gerando] = useActionState(gerarNovaSenha, null);
  const [confirmarSenha, setConfirmarSenha] = useState(false);
  useEffect(() => setConfirmarSenha(false), [rs]);

  return (
    <div className={s.form}>
      <form action={acao} className={`${m.corpo} ${m.campos}`} id="form-editar">
        <input type="hidden" name="id" value={u.id} />
        <p className="mono" style={{ fontSize: 13 }}>{u.email}</p>
        <label>
          <span className="rotulo">Nome</span>
          <input name="nome" defaultValue={u.nome ?? ''} required minLength={2} />
        </label>
        <CamposAcesso u={u} eu={eu} />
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
            <span className="rotulo">Senha</span>
            <p className={m.dica}>Gera uma nova senha provisória; a atual deixa de funcionar na hora.</p>
            {!confirmarSenha ? (
              <button type="button" className={m.botao} onClick={() => setConfirmarSenha(true)}>
                <Password size={16} /> Gerar nova senha
              </button>
            ) : (
              <span className={s.confirmar}>
                Confirmar troca da senha de {u.nome ?? u.email}?
                <button type="submit" form="form-senha" className={m.botaoPrim} disabled={gerando}>
                  {gerando ? 'Gerando...' : 'Sim, gerar'}
                </button>
                <button type="button" className={m.botao} onClick={() => setConfirmarSenha(false)}>
                  Cancelar
                </button>
              </span>
            )}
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
