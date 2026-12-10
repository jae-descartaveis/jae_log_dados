'use client';

import { ArrowLeft, Printer, Save } from '@carbon/icons-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { totalizar, type LinhaMovimentacao } from '@/lib/agendamento/movimentacao';
import s from '../agendamento.module.css';
import { CampoAssinatura } from './CampoAssinatura';
import { DocumentoMovimentacao } from './DocumentoMovimentacao';
import m from './movimentacao.module.css';

/**
 * Geração do Relatório de Movimentação (03/12/2026): mostra a folha como vai sair, com o campo de assinatura
 * (assinada com o mouse; pode ficar guardada no perfil) e o nome completo do fiscal. Salva no histórico, ou
 * salva e imprime. Depois de salvo, a folha fica com a assinatura gravada (o que foi para o histórico).
 */
export function GerarMovimentacao({
  data,
  chaves,
  usuarioNome,
  usuarioEmail,
  podeEditar,
  base,
}: {
  data: string;
  chaves: string[];
  usuarioNome: string;
  usuarioEmail: string;
  podeEditar: boolean;
  /** Onde fica a tela (10/12/2026: /fiscal/movimentacao). */
  base: string;
}) {
  const [linhas, setLinhas] = useState<LinhaMovimentacao[] | null>(null);
  const [erro, setErro] = useState('');
  const [salva, setSalva] = useState<string | null>(null);
  const [assinatura, setAssinatura] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [guardar, setGuardar] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [gravado, setGravado] = useState<{ id: number; geradoEm: string; imprimir: boolean } | null>(null);
  const [abertoEm] = useState(() => new Date().toISOString());
  /** Pop-up de senha antes de assinar (04/12/2026): usuário já preenchido, só a senha. */
  const [confirmar, setConfirmar] = useState<{ imprimir: boolean } | null>(null);
  const [senha, setSenha] = useState('');
  const [erroSenha, setErroSenha] = useState('');

  useEffect(() => {
    if (!chaves.length) {
      setLinhas([]);
      return;
    }
    fetch(`/api/agendamento/movimentacao?chaves=${chaves.join(',')}`, { cache: 'no-store' })
      .then(async (r) => {
        const j = (await r.json()) as { linhas?: LinhaMovimentacao[]; erro?: string };
        if (!r.ok || !j.linhas) throw new Error(j.erro ?? 'Erro ao ler as NF-e.');
        setLinhas(j.linhas);
      })
      .catch((e) => setErro(e instanceof Error ? e.message : 'Erro ao ler as NF-e.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaves.join(',')]);

  useEffect(() => {
    fetch('/api/agendamento/assinatura', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { assinatura: { nome: string; imagem: string } | null } | null) => {
        if (!j?.assinatura) return;
        setSalva(j.assinatura.imagem);
        setNome((n) => n || j.assinatura!.nome);
        setGuardar(false);
      })
      .catch(() => undefined);
  }, []);

  // Salvo com "e imprimir": imprime depois que a folha já mostra a versão gravada.
  useEffect(() => {
    if (gravado?.imprimir) {
      const t = setTimeout(() => window.print(), 200);
      return () => clearTimeout(t);
    }
  }, [gravado]);

  const pedirSenha = (imprimir: boolean) => {
    setErro('');
    if (!assinatura) return setErro('Assine no campo do fiscal, no canto inferior direito da folha.');
    if (nome.trim().length < 3) return setErro('Informe o nome completo do fiscal.');
    setSenha('');
    setErroSenha('');
    setConfirmar({ imprimir });
  };

  const salvar = async (imprimir: boolean) => {
    setErro('');
    setErroSenha('');
    if (!senha) return setErroSenha('Digite a sua senha.');
    setSalvando(true);
    try {
      const r = await fetch('/api/agendamento/movimentacao/historico', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data, chaves: linhas!.map((l) => l.chave), fiscalNome: nome.trim(), assinatura, salvarAssinatura: guardar, senha }),
      });
      const j = (await r.json()) as { id?: number; geradoEm?: string; erro?: string; senha?: boolean };
      // Senha errada: o pop-up fica aberto para tentar de novo.
      if (j.senha) {
        setSenha('');
        return setErroSenha(j.erro ?? 'Senha incorreta.');
      }
      setConfirmar(null);
      setSenha('');
      if (!r.ok || !j.id) throw new Error(j.erro ?? 'Erro ao salvar o relatório.');
      setGravado({ id: j.id, geradoEm: j.geradoEm!, imprimir });
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar o relatório.');
    } finally {
      setSalvando(false);
    }
  };

  const voltar = `${base}?data=${data}`;
  return (
    <main className={`${s.pagina} ${m.paginaDoc}`}>
      <div className={s.cabecalho} data-nao-imprimir>
        <div>
          <h1 className={s.titulo}>Gerar relatório de movimentação</h1>
          <p className={s.sub}>
            {gravado
              ? 'Relatório assinado e salvo no histórico.'
              : 'Confira a folha, assine com o mouse no campo do fiscal (canto inferior direito) e informe o nome completo.'}
          </p>
        </div>
        <div className={s.acoes}>
          <Link href={voltar} className={p.botao}>
            <ArrowLeft size={16} /> Voltar
          </Link>
          {gravado && (
            <>
              <Link href={`${base}/historico`} className={p.botao}>
                Histórico
              </Link>
              <button className={p.botaoPrim} onClick={() => window.print()}>
                <Printer size={16} /> Imprimir
              </button>
            </>
          )}
        </div>
      </div>

      {!podeEditar && (
        <div className={p.erro} data-nao-imprimir>
          Seu acesso ao Fiscal é só de leitura: dá para ver a folha, mas não assinar nem salvar.
        </div>
      )}
      {erro && (
        <div className={p.erro} data-nao-imprimir>
          {erro}
        </div>
      )}
      {linhas === null && !erro && (
        <div className={s.vazio} data-nao-imprimir>
          Montando o relatório…
        </div>
      )}
      {linhas !== null && linhas.length === 0 && (
        <div className={p.erro} data-nao-imprimir>
          Nenhuma NF-e válida escolhida. <Link href={voltar}>Volte e marque as linhas.</Link>
        </div>
      )}

      {linhas !== null && linhas.length > 0 && (
        <>
          {!gravado && podeEditar && (
            <div className={`${s.filtros} ${m.barraAcoes}`} data-nao-imprimir>
              <label className={p.check} style={{ padding: 0 }}>
                <input type="checkbox" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} />
                Guardar esta assinatura e o nome no meu perfil para os próximos relatórios
              </label>
              <span style={{ display: 'flex', gap: 8 }}>
                <button className={p.botao} onClick={() => pedirSenha(false)} disabled={salvando}>
                  <Save size={16} /> Salvar no histórico
                </button>
                <button className={p.botaoPrim} onClick={() => pedirSenha(true)} disabled={salvando}>
                  <Printer size={16} /> Salvar no histórico e imprimir
                </button>
              </span>
            </div>
          )}
          <DocumentoMovimentacao
            linhas={linhas}
            totais={totalizar(linhas)}
            de={data}
            ate={data}
            usuarioNome={usuarioNome}
            geradoEm={gravado?.geradoEm ?? abertoEm}
            assinatura={
              gravado || !podeEditar ? (
                <CampoAssinatura editavel={false} imagem={gravado ? assinatura : null} nome={gravado ? nome.trim() : ''} />
              ) : (
                <CampoAssinatura editavel salva={salva} nome={nome} aoAssinar={setAssinatura} aoMudarNome={setNome} />
              )
            }
          />
        </>
      )}
      {confirmar && (
        <div className={m.modalFundo} data-nao-imprimir onMouseDown={(e) => e.target === e.currentTarget && !salvando && setConfirmar(null)}>
          <form
            className={m.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-senha"
            onSubmit={(e) => {
              e.preventDefault();
              salvar(confirmar.imprimir);
            }}
          >
            <h2 id="titulo-senha">Confirmar assinatura</h2>
            <p>Digite a sua senha para assinar o relatório como fiscal.</p>
            <label>
              <span className="rotulo">Usuário</span>
              <input value={usuarioEmail} readOnly autoComplete="username" />
            </label>
            <label>
              <span className="rotulo">Senha</span>
              <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoFocus autoComplete="current-password" />
            </label>
            {erroSenha && <div className={p.erro}>{erroSenha}</div>}
            <div className={m.modalAcoes}>
              <button type="button" className={p.botao} onClick={() => setConfirmar(null)} disabled={salvando}>
                Cancelar
              </button>
              <button type="submit" className={p.botaoPrim} disabled={salvando}>
                {salvando ? 'Assinando…' : confirmar.imprimir ? 'Assinar, salvar e imprimir' : 'Assinar e salvar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
