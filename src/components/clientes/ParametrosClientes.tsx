'use client';

import { ArrowDown, ArrowUp, Edit, View, ViewOff } from '@carbon/icons-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { adicionarDocumento, alterarDocumento, salvarConfig, type Resposta } from '@/app/(clientes)/clientes/acoes';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import type { DocumentoExigido } from '@/lib/clientes/tipos';
import s from './clientes.module.css';

/**
 * Parâmetros (só o perfil Cadastro): lista de documentos exigidos por tipo de cliente, dias para uma solicitação
 * ser considerada parada e quem recebe o aviso de solicitação nova. Documento desativado sai das solicitações novas;
 * as antigas continuam mostrando o que já foi enviado.
 */
export function ParametrosClientes({ documentos, diasAlerta, emailsCadastro }: { documentos: DocumentoExigido[]; diasAlerta: number; emailsCadastro: string }) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const executar = async (f: () => Promise<Resposta>) => {
    setOcupado(true);
    setMsg(null);
    try {
      const r = await chamarAcao(f);
      setMsg(r.ok ? { ok: true, texto: r.mensagem ?? 'Salvo.' } : { ok: false, texto: r.erro });
      if (r.ok) iniciar(() => router.refresh());
      return r.ok;
    } catch (e) {
      setMsg({ ok: false, texto: e instanceof Error ? e.message : 'Erro inesperado.' });
      return false;
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className={`${s.pagina} ${s.estreita}`}>
      <div>
        <h1 className={s.titulo}>Parâmetros do cadastro de clientes</h1>
        <p className={s.sub}>Lista de documentos pedidos ao vendedor e avisos. Só o setor de cadastro altera.</p>
      </div>
      {msg && <div className={msg.ok ? s.ok : s.erro}>{msg.texto}</div>}
      <div className={s.grade2} style={{ alignItems: 'start' }}>
        {(['PJ', 'PF'] as const).map((tipo) => (
          <ListaTipo key={tipo} tipo={tipo} docs={documentos.filter((d) => d.tipo === tipo)} ocupado={ocupado} executar={executar} />
        ))}
      </div>
      <Config diasAlerta={diasAlerta} emailsCadastro={emailsCadastro} ocupado={ocupado} executar={executar} />
    </div>
  );
}

function ListaTipo({ tipo, docs, ocupado, executar }: { tipo: 'PJ' | 'PF'; docs: DocumentoExigido[]; ocupado: boolean; executar: (f: () => Promise<Resposta>) => Promise<boolean> }) {
  const [novo, setNovo] = useState('');
  const ativos = docs.filter((d) => d.ativo);
  // Trocar de posição = trocar a ordem com o vizinho (entre os ativos).
  const mover = (d: DocumentoExigido, dir: -1 | 1) => {
    const i = ativos.findIndex((x) => x.id === d.id);
    const viz = ativos[i + dir];
    if (!viz) return;
    executar(async () => {
      const a = await alterarDocumento(d.id, { ordem: viz.ordem === d.ordem ? viz.ordem + dir : viz.ordem });
      if (!a.ok) return a;
      return alterarDocumento(viz.id, { ordem: d.ordem });
    });
  };
  const renomear = (d: DocumentoExigido) => {
    const nome = window.prompt('Novo nome do documento:', d.nome);
    if (nome && nome.trim() !== d.nome) executar(() => alterarDocumento(d.id, { nome }));
  };
  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>{tipo === 'PJ' ? 'Documentos exigidos: empresa (PJ)' : 'Documentos exigidos: pessoa física (PF)'}</h2>
      <ul className={s.listaDocs}>
        {[...ativos, ...docs.filter((d) => !d.ativo)].map((d) => (
          <li key={d.id}>
            <span className={s.nomeDoc} data-inativo={d.ativo ? undefined : ''}>
              {d.nome}
            </span>
            {d.ativo && (
              <>
                <button type="button" className={s.icone} disabled={ocupado || ativos[0]?.id === d.id} onClick={() => mover(d, -1)} aria-label={`Subir ${d.nome}`} title="Subir">
                  <ArrowUp size={16} />
                </button>
                <button type="button" className={s.icone} disabled={ocupado || ativos.at(-1)?.id === d.id} onClick={() => mover(d, 1)} aria-label={`Descer ${d.nome}`} title="Descer">
                  <ArrowDown size={16} />
                </button>
              </>
            )}
            <button type="button" className={s.icone} disabled={ocupado} onClick={() => renomear(d)} aria-label={`Renomear ${d.nome}`} title="Renomear">
              <Edit size={16} />
            </button>
            <button
              type="button"
              className={s.icone}
              disabled={ocupado}
              onClick={() => executar(() => alterarDocumento(d.id, { ativo: !d.ativo }))}
              aria-label={d.ativo ? `Tirar ${d.nome} da lista` : `Voltar ${d.nome} para a lista`}
              title={d.ativo ? 'Tirar da lista' : 'Voltar para a lista'}
            >
              {d.ativo ? <ViewOff size={16} /> : <View size={16} />}
            </button>
          </li>
        ))}
      </ul>
      <form
        className={s.linhaAdd}
        onSubmit={async (e) => {
          e.preventDefault();
          if (await executar(() => adicionarDocumento(tipo, novo))) setNovo('');
        }}
      >
        <input className={s.texto} value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Novo documento" maxLength={80} aria-label="Novo documento" />
        <button type="submit" className={s.botao} disabled={ocupado || novo.trim().length < 2}>
          Incluir
        </button>
      </form>
    </section>
  );
}

function Config({ diasAlerta, emailsCadastro, ocupado, executar }: { diasAlerta: number; emailsCadastro: string; ocupado: boolean; executar: (f: () => Promise<Resposta>) => Promise<boolean> }) {
  return (
    <form
      className={`${s.bloco} ${s.form}`}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        executar(() => salvarConfig(Number(f.get('dias')), String(f.get('emails') ?? '')));
      }}
    >
      <h2 className={s.blocoTitulo}>Avisos</h2>
      <div className={s.grade2}>
        <label className={s.campo}>
          Dias sem movimentação para ficar parada
          <input name="dias" type="number" min={1} max={60} defaultValue={diasAlerta} />
        </label>
        <label className={s.campo}>
          <span>
            E-mails que recebem solicitação nova <span className={s.opc}>(em branco = todos do perfil Cadastro)</span>
          </span>
          <input name="emails" defaultValue={emailsCadastro} placeholder="Separe por vírgula" />
        </label>
      </div>
      <div>
        <button type="submit" className={s.botaoPrim} disabled={ocupado}>
          Salvar
        </button>
      </div>
    </form>
  );
}
