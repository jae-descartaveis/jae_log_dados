'use client';

import { Checkmark, Close, DocumentPdf, TrashCan, Upload } from '@carbon/icons-react';
import { useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { descricaoCurta, ETAPAS_DEVOLUCAO, RETORNO_MAX_BYTES, type Devolucao } from '@/lib/agendamento/devolucoes';
import { fmtData } from '@/lib/agendamento/regras';
import { supabaseNavegador } from '@/lib/supabase/navegador';
import s from '../agendamento.module.css';
import m from '../movimentacao/movimentacao.module.css';
import d from './devolucoes.module.css';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const fmtTamanho = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const rotulo = (x: Devolucao) => `${fmtData(x.data)} · NF ${x.nf ?? '—'} · ${x.fornecedor}`;

/**
 * Descida das devoluções (07/12/2026). A subida é a devolução registrada, que vai para revisão; a descida é o PDF
 * revisado que volta e é anexado aqui, associado a uma devolução que subiu. Uma linha por devolução do período,
 * com a situação (aguardando ou revisada) e os PDFs anexados.
 */
export function Descida({
  lista,
  usuarioId,
  admin,
  onMudou,
}: {
  lista: Devolucao[] | null;
  usuarioId: string;
  admin: boolean;
  onMudou: (x: Devolucao) => void;
}) {
  const [anexar, setAnexar] = useState<{ devolucaoId: number | null } | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState<number | null>(null);

  const remover = async (x: Devolucao, retornoId: number, nome: string) => {
    if (!window.confirm(`Remover o PDF revisado "${nome}" da devolução de ${fmtData(x.data)} da NF ${x.nf ?? '—'}? Não dá para desfazer.`)) return;
    setErro('');
    setOcupado(retornoId);
    try {
      const r = await fetch(`/api/agendamento/devolucoes/retorno?id=${retornoId}`, { method: 'DELETE' });
      const j = (await r.json()) as { devolucao?: Devolucao; erro?: string };
      if (!r.ok || !j.devolucao) throw new Error(j.erro ?? 'Erro ao remover o PDF.');
      onMudou(j.devolucao);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao remover o PDF.');
    } finally {
      setOcupado(null);
    }
  };

  const aguardando = (lista ?? []).filter((x) => !x.retornos.length).length;

  return (
    <>
      <div className={d.barraDescida}>
        <p className={p.dica}>
          {lista === null ? '' : `${aguardando} de ${lista.length} ${lista.length === 1 ? 'devolução aguardando' : 'devoluções aguardando'} o PDF revisado neste período.`}
        </p>
        <button className={p.botaoPrim} onClick={() => setAnexar({ devolucaoId: null })} disabled={!lista?.length}>
          <Upload size={16} /> Anexar PDF revisado
        </button>
      </div>

      {erro && <div className={p.erro}>{erro}</div>}

      <div className={s.tabelaCaixa} style={{ minHeight: 0, maxHeight: 'none' }}>
        <table className={s.tabela}>
          <thead>
            <tr>
              <th>Data da devolução</th>
              <th>NF</th>
              <th>Fornecedor</th>
              <th>Itens</th>
              <th>Andamento</th>
              <th>PDF revisado</th>
              <th aria-label="Ações" />
            </tr>
          </thead>
          <tbody>
            {(lista ?? []).map((x) => {
              const itens = x.itens.map((i) => descricaoCurta(i.descricao)).join(', ');
              return (
                <tr key={x.id} className={d.primeiraLinha}>
                  <td>{fmtData(x.data)}</td>
                  <td className="mono">{x.nf ?? '—'}</td>
                  <td className={d.texto} title={x.fornecedor}>
                    {x.fornecedor}
                  </td>
                  <td className={d.texto} title={itens}>
                    {itens}
                  </td>
                  <td>
                    <LinhaDoTempo devolucao={x} />
                  </td>
                  <td>
                    {x.retornos.map((r) => (
                      <div key={r.id} className={d.retorno}>
                        <a
                          href={`/api/agendamento/devolucoes/retorno?id=${r.id}`}
                          target="_blank"
                          rel="noopener"
                          title={`Anexado por ${r.usuarioNome || '—'} em ${quando(r.enviadoEm)}${r.observacao ? `. Obs.: ${r.observacao}` : ''}`}
                        >
                          <DocumentPdf size={16} /> {r.nomeArquivo}
                        </a>
                        <span className={p.dica}>
                          {fmtTamanho(r.tamanho)} · {r.usuarioNome || '—'} · {quando(r.enviadoEm)}
                        </span>
                        {(admin || r.enviadoPor === usuarioId) && (
                          <button
                            className={d.botaoIcone}
                            onClick={() => remover(x, r.id, r.nomeArquivo)}
                            disabled={ocupado !== null}
                            aria-label={`Remover o PDF revisado ${r.nomeArquivo}`}
                            title="Remover"
                          >
                            <TrashCan size={16} />
                          </button>
                        )}
                      </div>
                    ))}
                  </td>
                  <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                    <button className={p.botao} onClick={() => setAnexar({ devolucaoId: x.id })} disabled={ocupado !== null}>
                      <Upload size={16} /> Anexar
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {lista === null && <div className={s.vazio}>Lendo as devoluções…</div>}
        {lista !== null && lista.length === 0 && <div className={s.vazio}>Nenhuma devolução neste período.</div>}
      </div>

      {anexar && lista && (
        <PopupRetorno
          lista={lista}
          inicial={anexar.devolucaoId}
          onFechar={() => setAnexar(null)}
          onSalvou={(x) => {
            setAnexar(null);
            onMudou(x);
          }}
        />
      )}
    </>
  );
}

/**
 * Linha do tempo da devolução (07/12/2026): um ponto por etapa de ETAPAS_DEVOLUCAO, ligados por um traço.
 * Feita: ponto cheio; a próxima a fazer: em destaque; as demais: vazias. Ao passar o mouse, quem e quando.
 */
function LinhaDoTempo({ devolucao }: { devolucao: Devolucao }) {
  const etapas = ETAPAS_DEVOLUCAO.map((e) => ({ ...e, feito: e.feita(devolucao) }));
  const proxima = etapas.findIndex((e) => !e.feito);
  return (
    <ol className={d.linhaTempo} aria-label="Andamento da devolução">
      {etapas.map((e, n) => {
        const estado = e.feito ? 'feita' : n === proxima ? 'atual' : 'futura';
        const titulo = e.feito ? `${e.nome}: ${e.feito.por || '—'} em ${quando(e.feito.em)}` : `${e.nome}: pendente`;
        return (
          <li key={e.chave} className={d.etapa} data-estado={estado} title={titulo} aria-label={titulo}>
            <span className={d.ponto} aria-hidden />
            <span className={d.nomeEtapa}>{e.nome}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Pop-up para anexar o PDF revisado: escolhe a devolução que subiu, o arquivo e, se quiser, uma observação. */
function PopupRetorno({ lista, inicial, onFechar, onSalvou }: { lista: Devolucao[]; inicial: number | null; onFechar: () => void; onSalvou: (x: Devolucao) => void }) {
  const [devolucaoId, setDevolucaoId] = useState<number | ''>(inicial ?? '');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [observacao, setObservacao] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  // As que aguardam o retorno primeiro; dentro de cada grupo, a ordem da lista (mais nova primeiro).
  const opcoes = [...lista.filter((x) => !x.retornos.length), ...lista.filter((x) => x.retornos.length)];
  const escolhida = lista.find((x) => x.id === devolucaoId) ?? null;

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    if (!devolucaoId) return setErro('Escolha a devolução que este PDF revisa.');
    if (!arquivo) return setErro('Escolha o PDF revisado.');
    if (!/\.pdf$/i.test(arquivo.name) && arquivo.type !== 'application/pdf') return setErro('Anexe um arquivo PDF.');
    if (arquivo.size > RETORNO_MAX_BYTES) return setErro(`O PDF passa de ${RETORNO_MAX_BYTES / 1024 / 1024} MB.`);
    const nome = /\.pdf$/i.test(arquivo.name) ? arquivo.name : `${arquivo.name}.pdf`;
    setSalvando(true);
    try {
      const post = async (corpo: object) => {
        const r = await fetch('/api/agendamento/devolucoes/retorno', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
        const j = (await r.json()) as { caminho?: string; token?: string; devolucao?: Devolucao; erro?: string };
        if (!r.ok) throw new Error(j.erro ?? 'Erro ao anexar o PDF.');
        return j;
      };
      // 1) link de envio assinado; 2) o PDF vai direto para o Storage; 3) o servidor confere e registra.
      const link = await post({ etapa: 'link', devolucaoId, nome, tamanho: arquivo.size });
      if (!link.caminho || !link.token) throw new Error('Erro ao preparar o envio do PDF.');
      const { error } = await supabaseNavegador().storage.from('devolucoes').uploadToSignedUrl(link.caminho, link.token, arquivo, { contentType: 'application/pdf' });
      if (error) throw new Error(`Erro ao enviar o PDF: ${error.message}`);
      const ok = await post({ etapa: 'confirmar', devolucaoId, caminho: link.caminho, nome, observacao });
      if (!ok.devolucao) throw new Error('Erro ao registrar o PDF.');
      onSalvou(ok.devolucao);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao anexar o PDF.');
      setSalvando(false);
    }
  };

  return (
    <div className={m.modalFundo} onMouseDown={(e) => e.target === e.currentTarget && !salvando && onFechar()}>
      <form className={`${m.modal} ${d.modalRetorno}`} role="dialog" aria-modal="true" aria-labelledby="titulo-retorno" onSubmit={salvar} noValidate>
        <h2 id="titulo-retorno">Anexar PDF revisado</h2>
        <p>O PDF que voltou da revisão fica associado à devolução que subiu.</p>
        <label className={d.campoRetorno}>
          <span className="rotulo">Devolução</span>
          <select value={devolucaoId} onChange={(e) => setDevolucaoId(e.target.value ? Number(e.target.value) : '')} disabled={salvando}>
            <option value="">Escolha a devolução</option>
            {opcoes.map((x) => (
              <option key={x.id} value={x.id}>
                {rotulo(x)}
                {x.retornos.length ? ' (já revisada)' : ''}
              </option>
            ))}
          </select>
        </label>
        {escolhida && (
          <p className={`${p.dica} ${d.itensEscolhida}`}>
            Itens: {escolhida.itens.map((i) => `${descricaoCurta(i.descricao)} (${i.quantidade.toLocaleString('pt-BR')} ${i.unidade})`).join('; ')}
            {escolhida.retornos.length ? `. Já tem ${escolhida.retornos.length} PDF revisado; este fica junto, como o mais novo.` : ''}
          </p>
        )}
        <label className={d.campoRetorno}>
          <span className="rotulo">PDF revisado (até {RETORNO_MAX_BYTES / 1024 / 1024} MB)</span>
          <input type="file" accept="application/pdf,.pdf" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} disabled={salvando} />
        </label>
        <label className={d.campoRetorno}>
          <span className="rotulo">Observação (opcional)</span>
          <input value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={500} disabled={salvando} />
        </label>
        {erro && <div className={p.erro}>{erro}</div>}
        <div className={m.modalAcoes}>
          <button type="button" className={p.botao} onClick={onFechar} disabled={salvando}>
            <Close size={16} /> Cancelar
          </button>
          <button type="submit" className={p.botaoPrim} disabled={salvando}>
            <Checkmark size={16} /> {salvando ? 'Enviando…' : 'Anexar'}
          </button>
        </div>
      </form>
    </div>
  );
}
