'use client';

import { Checkmark, Close, Edit, TrashCan } from '@carbon/icons-react';
import { useEffect, useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { type CapacidadeProduto, type Curva, type ParametrosPicking } from '@/lib/estoque/consolidado';
import { fmtQtd } from '@/lib/estoque/picking';
import e from './estoque.module.css';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const numero = (v: string) => Number(v.replace(',', '.'));
const texto = (n: number) => String(n).replace('.', ',');

/**
 * Parâmetros do alerta do picking (09/12/2026, migração 0048): dias de estoque no picking por curva ABC (capacidade de
 * referência = média diária × dias) e as faixas do alerta. Embaixo, os produtos com capacidade definida à mão, que
 * valem no lugar da curva. Leitor só vê; operador e administrador gravam.
 */
export function PopupParametros({ podeEditar, onFechar, onSalvou }: { podeEditar: boolean; onFechar: () => void; onSalvou: () => void }) {
  const [par, setPar] = useState<(ParametrosPicking & { semMigracao?: boolean }) | null>(null);
  const [caps, setCaps] = useState<CapacidadeProduto[]>([]);
  const [form, setForm] = useState({ A: '', B: '', C: '', alerta: '', critica: '' });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [editando, setEditando] = useState<CapacidadeProduto | null>(null);

  const carregar = async () => {
    try {
      const r = await fetch('/api/estoque/parametros', { cache: 'no-store' });
      const j = (await r.json()) as { parametros?: ParametrosPicking & { semMigracao?: boolean }; capacidades?: CapacidadeProduto[]; erro?: string };
      if (!r.ok || !j.parametros) throw new Error(j.erro ?? 'Erro ao ler os parâmetros.');
      setPar(j.parametros);
      setCaps(j.capacidades ?? []);
      setForm({ A: texto(j.parametros.dias.A), B: texto(j.parametros.dias.B), C: texto(j.parametros.dias.C), alerta: texto(j.parametros.faixaAlerta), critica: texto(j.parametros.faixaCritica) });
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Erro ao ler os parâmetros.');
    }
  };
  useEffect(() => {
    carregar();
  }, []);
  useEffect(() => {
    const tecla = (x: KeyboardEvent) => x.key === 'Escape' && !salvando && !editando && onFechar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onFechar, salvando, editando]);

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setErro('');
    setSalvando(true);
    try {
      const r = await fetch('/api/estoque/parametros', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dias: { A: numero(form.A), B: numero(form.B), C: numero(form.C) }, faixaAlerta: numero(form.alerta), faixaCritica: numero(form.critica) }),
      });
      const j = (await r.json()) as { ok?: boolean; erro?: string };
      if (!r.ok || !j.ok) throw new Error(j.erro ?? 'Erro ao gravar.');
      onSalvou();
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Erro ao gravar.');
      setSalvando(false);
    }
  };

  const campo = (k: keyof typeof form, rotulo: string, sufixo: string) => (
    <label>
      <span className="rotulo">{rotulo}</span>
      <span className={e.campoSufixo}>
        <input
          inputMode="decimal"
          value={form[k]}
          onChange={(x) => setForm((v) => ({ ...v, [k]: x.target.value.replace(/[^\d,.]/g, '').slice(0, 6) }))}
          disabled={!podeEditar}
          aria-label={rotulo}
        />
        {sufixo}
      </span>
    </label>
  );

  return (
    <div className={e.modalFundo} onMouseDown={(x) => x.target === x.currentTarget && !salvando && !editando && onFechar()}>
      <form className={`${e.modal} ${e.modalLargo}`} role="dialog" aria-modal="true" aria-labelledby="titulo-parametros" onSubmit={salvar} noValidate>
        <h2 id="titulo-parametros">Parâmetros do picking</h2>
        <p>
          Capacidade de referência do picking = média diária de venda × dias da curva do produto. O alerta aparece quando o saldo do picking fica abaixo das faixas. Um
          produto com capacidade definida usa a quantidade dele no lugar da curva.
        </p>
        {par?.semMigracao && <div className={p.erro}>A migração 0048 ainda não rodou no banco: valem os valores padrão e nada pode ser gravado.</div>}
        <div className={e.endereco}>
          {campo('A', 'Curva A', 'dias')}
          {campo('B', 'Curva B', 'dias')}
          {campo('C', 'Curva C', 'dias')}
        </div>
        <div className={e.endereco}>
          {campo('alerta', 'Faixa de alerta', '%')}
          {campo('critica', 'Faixa crítica', '%')}
        </div>
        {par?.atualizadoEm && (
          <p className={e.semDado}>
            Alterado por {par.usuarioNome || '—'} em {quando(par.atualizadoEm)}.
          </p>
        )}

        <h3 className={e.subtitulo}>Capacidade definida por produto ({caps.length})</h3>
        {caps.length ? (
          <div className={e.listaModal}>
            <table className={e.tabela}>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Descrição</th>
                  <th data-num>Capacidade</th>
                  <th>Alterado</th>
                  {podeEditar && <th aria-label="Ações" />}
                </tr>
              </thead>
              <tbody>
                {caps.map((c) => (
                  <tr key={c.codigo}>
                    <td className={e.mono}>{c.codigo}</td>
                    <td className={e.descricao} title={c.descricao}>
                      {c.descricao}
                    </td>
                    <td data-num>{fmtQtd(c.capacidade)}</td>
                    <td title={quando(c.atualizadoEm)}>{c.usuarioNome || '—'}</td>
                    {podeEditar && (
                      <td className={e.acoes}>
                        <button type="button" className={e.botaoIcone} onClick={() => setEditando(c)} aria-label={`Editar a capacidade de ${c.codigo}`} title="Editar">
                          <Edit size={16} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={e.semDado}>Nenhum produto com capacidade definida: todos usam a curva. Para definir, use o lápis na coluna Capacidade do alerta ou o detalhe do produto na Consulta.</p>
        )}

        {erro && <div className={p.erro}>{erro}</div>}
        <div className={e.modalAcoes}>
          <button type="button" className={p.botao} onClick={onFechar} disabled={salvando}>
            <Close size={16} /> {podeEditar ? 'Cancelar' : 'Fechar'}
          </button>
          {podeEditar && (
            <button type="submit" className={p.botaoPrim} disabled={salvando || !par || par.semMigracao}>
              <Checkmark size={16} /> {salvando ? 'Gravando…' : 'Gravar'}
            </button>
          )}
        </div>
      </form>
      {editando && (
        <PopupCapacidade
          codigo={editando.codigo}
          descricao={editando.descricao}
          definida={editando.capacidade}
          porCurva={null}
          onFechar={() => setEditando(null)}
          onSalvou={() => {
            setEditando(null);
            carregar();
          }}
        />
      )}
    </div>
  );
}

/** Capacidade do picking de um produto: define a quantidade ou volta para a curva. */
export function PopupCapacidade({
  codigo,
  descricao,
  definida,
  porCurva,
  curva,
  diasCurva,
  onFechar,
  onSalvou,
}: {
  codigo: string;
  descricao: string;
  definida: number | null;
  /** Capacidade pela curva (média diária × dias); null quando não se sabe aqui. */
  porCurva: number | null;
  curva?: Curva;
  diasCurva?: number;
  onFechar: () => void;
  onSalvou: () => void;
}) {
  const [valor, setValor] = useState(definida !== null ? texto(definida) : '');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    const tecla = (x: KeyboardEvent) => x.key === 'Escape' && !salvando && onFechar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onFechar, salvando]);

  const gravar = async (capacidade: number | null) => {
    setErro('');
    setSalvando(true);
    try {
      const r = await fetch('/api/estoque/parametros', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo, capacidade }) });
      const j = (await r.json()) as { ok?: boolean; erro?: string };
      if (!r.ok || !j.ok) throw new Error(j.erro ?? 'Erro ao gravar.');
      onSalvou();
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Erro ao gravar.');
      setSalvando(false);
    }
  };

  return (
    <div className={e.modalFundo} style={{ zIndex: 70 }} onMouseDown={(x) => x.target === x.currentTarget && !salvando && onFechar()}>
      <form
        className={e.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-capacidade"
        onSubmit={(ev) => {
          ev.preventDefault();
          gravar(valor.trim() ? numero(valor) : null);
        }}
        noValidate
      >
        <h2 id="titulo-capacidade">Capacidade do picking · {codigo}</h2>
        <p>{descricao}</p>
        <p>
          Quantidade que cabe no picking deste produto (na unidade de venda). O alerta compara o saldo do picking com ela. Vazio = usar a curva
          {porCurva !== null ? ` (${fmtQtd(porCurva)}${curva && diasCurva ? `: curva ${curva}, ${texto(diasCurva)} dias de venda` : ''})` : ''}.
        </p>
        <label className={e.campoCodigo}>
          <span className="rotulo">Capacidade</span>
          <input inputMode="decimal" value={valor} onChange={(x) => setValor(x.target.value.replace(/[^\d,.]/g, '').slice(0, 10))} autoFocus aria-label="Capacidade" />
        </label>
        {erro && <div className={p.erro}>{erro}</div>}
        <div className={e.modalAcoes}>
          {definida !== null && (
            <button type="button" className={p.botao} onClick={() => gravar(null)} disabled={salvando} title="Apaga a capacidade do produto e volta para a curva">
              <TrashCan size={16} /> Usar a curva
            </button>
          )}
          <button type="button" className={p.botao} onClick={onFechar} disabled={salvando}>
            <Close size={16} /> Cancelar
          </button>
          <button type="submit" className={p.botaoPrim} disabled={salvando}>
            <Checkmark size={16} /> {salvando ? 'Gravando…' : 'Gravar'}
          </button>
        </div>
      </form>
    </div>
  );
}
