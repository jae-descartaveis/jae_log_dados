'use client';

import { ChevronDown, ChevronRight, Close, Renew, Return, Send } from '@carbon/icons-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { NfeAgendamento } from '@/lib/agendamento/nfe';
import { fmtData, fmtMoeda, fmtNum, INICIO_NFE } from '@/lib/agendamento/regras';
import s from './agendamento.module.css';

/** A NF abre os itens? Precisa de número e de agendamento a partir de INICIO_NFE (sem retroativos). */
export const nfAbrivel = (nf: string | null | undefined, dataAgenda: string) => !!(nf && /\d/.test(nf) && dataAgenda >= INICIO_NFE);

/**
 * Número da NF clicável nas tabelas da Agenda e do Recebimento (02/12/2026): abre e fecha o menu com os itens
 * logo abaixo da linha. Não marca a linha nem abre o painel (para o clique e o duplo clique ali).
 */
export function BotaoNf({ nf, aberta, onClick, extra }: { nf: string; aberta: boolean; onClick: () => void; extra?: React.ReactNode }) {
  return (
    <button
      type="button"
      className={s.nfeAbrir}
      aria-expanded={aberta}
      title={aberta ? 'Fechar os itens da nota' : 'Ver os itens da nota (contabilidade)'}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {aberta ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      {nf}
      {extra}
    </button>
  );
}

/**
 * Menu suspenso da linha: itens de uma ou mais NFs do agendamento, com botão Fechar. `devolucao` (só no
 * Recebimento, para quem não é leitor) mostra o botão Devolução de Item em cada nota.
 */
export function MenuNfe({
  nfs,
  fornecedor,
  dataAgenda,
  onFechar,
  devolucao,
}: {
  nfs: string[];
  fornecedor: string;
  dataAgenda: string;
  onFechar: () => void;
  devolucao?: { agendamentoId: number };
}) {
  return (
    <div className={s.nfeMenu} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <div className={s.nfeMenuTopo}>
        <span className="rotulo">Itens da NF-e (contabilidade) · {fornecedor}</span>
        <button type="button" className={s.acaoLinha} onClick={onFechar} title="Fechar os itens">
          <Close size={14} /> Fechar
        </button>
      </div>
      {nfs.map((nf) => (
        <div key={nf} className={s.nfeMenuNota}>
          {nfs.length > 1 && <strong className="mono">NF {nf}</strong>}
          <ItensNfe nf={nf} fornecedor={fornecedor} dataAgenda={dataAgenda} devolucao={devolucao} />
        </div>
      ))}
    </div>
  );
}

/**
 * Botão "Buscar na contabilidade" (POST da rota). Desligado em 02/12/2026: a API só aceita conexões do Brasil e
 * a Vercel roda nos EUA. Os itens vêm só do robô no computador da empresa (scripts/agendamento/nfe-sincronizar.bat).
 * Religar quando a API liberar acesso de fora.
 */
const BUSCA_NA_TELA = false;

/** Resposta da rota por chave (nf|fornecedor|data): evita buscar de novo ao fechar e abrir o mesmo menu. */
const memoria = new Map<string, NfeAgendamento>();

const cnpj = (c: string | null) => (c && c.length === 14 ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : c);
const qtd = (n: number | null) => (n === null ? '—' : fmtNum(n, Number.isInteger(n) ? 0 : 2));

/**
 * Itens da NF-e de uma nota do agendamento (API de NF-e da contabilidade, 02/12/2026). Aberto pelo número
 * da NF na tabela de notas (painel da Agenda e bloco do Recebimento). Lê do banco; o botão busca na API.
 */
export function ItensNfe({ nf, fornecedor, dataAgenda, devolucao }: { nf: string; fornecedor: string; dataAgenda: string; devolucao?: { agendamentoId: number } }) {
  const chave = `${nf}|${fornecedor}|${dataAgenda}`;
  const router = useRouter();
  /** Devolução de Item (04/12/2026): itens marcados (null = fora do modo de escolha). */
  const [marcados, setMarcados] = useState<number[] | null>(null);
  const [nota, setNota] = useState<NfeAgendamento | null | undefined>(memoria.get(chave));
  const [erro, setErro] = useState('');
  const [buscando, setBuscando] = useState(false);
  const url = `/api/agendamento/nfe?${new URLSearchParams({ nf, fornecedor, data: dataAgenda })}`;

  const guardar = (n: NfeAgendamento | null) => {
    if (n && !n.semItens) memoria.set(chave, n);
    setNota(n);
  };

  useEffect(() => {
    if (memoria.has(chave)) return;
    let vivo = true;
    fetch(url)
      .then(async (r) => {
        const j = await r.json();
        if (!vivo) return;
        if (!r.ok) setErro(j.erro ?? `Erro ${r.status}`);
        else guardar(j.nota);
      })
      .catch(() => vivo && setErro('Falha de conexão.'));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  async function buscarAgora() {
    setBuscando(true);
    setErro('');
    try {
      const r = await fetch(url, { method: 'POST' });
      const j = await r.json();
      if (!r.ok) setErro(j.erro ?? `Erro ${r.status}`);
      else {
        guardar(j.nota);
        if (j.erro) setErro(j.erro);
      }
    } catch {
      setErro('Falha de conexão.');
    }
    setBuscando(false);
  }

  const botao = (rotulo: string) =>
    !BUSCA_NA_TELA ? (
      <span className={s.nfeObs}>Os itens chegam pela sincronização com a contabilidade, às 9h, 10h30, 12h, 15h, 16h e 17h (de segunda a sábado).</span>
    ) : (
      <button type="button" className={s.acaoLinha} onClick={buscarAgora} disabled={buscando}>
        <Renew size={14} />
        {buscando ? 'Buscando na contabilidade…' : rotulo}
      </button>
    );

  if (nota === undefined && !erro) return <div className={s.nfeItens}>Carregando itens da nota…</div>;

  return (
    <div className={s.nfeItens}>
      {erro && <p className={s.nfeAviso} data-tom="vermelho">{erro}</p>}
      {!nota ? (
        <div className={s.nfeLinha}>
          <span>Nota ainda não disponível na contabilidade.</span>
          {botao('Buscar na contabilidade')}
        </div>
      ) : (
        <>
          <dl className={s.nfeCabecalho}>
            <div>
              <dt>Emitente</dt>
              <dd title={nota.emitenteFantasia ?? undefined}>
                {nota.emitenteNome ?? '—'} <span className="mono">{cnpj(nota.emitenteCnpj)}</span>
              </dd>
            </div>
            <div>
              <dt>NF / série</dt>
              <dd className="mono">
                {nota.numero} / {nota.serie ?? '—'}
              </dd>
            </div>
            <div>
              <dt>Emissão</dt>
              <dd>{fmtData(nota.emissao)}</dd>
            </div>
            <div>
              <dt>Valor</dt>
              <dd className="mono">{nota.valor === null ? '—' : fmtMoeda(nota.valor)}</dd>
            </div>
            <div>
              <dt>Volumes</dt>
              <dd className="mono">{qtd(nota.volumes)}</dd>
            </div>
            <div>
              <dt>Peso bruto (kg)</dt>
              <dd className="mono">{nota.pesoBruto === null ? '—' : fmtNum(nota.pesoBruto, 2)}</dd>
            </div>
            {nota.transportadora && (
              <div>
                <dt>Transportadora</dt>
                <dd>{nota.transportadora}</dd>
              </div>
            )}
          </dl>
          {nota.cancelada && (
            <p className={s.nfeAviso} data-tom="vermelho">
              Esta NF-e está cancelada na contabilidade.
            </p>
          )}
          {nota.conferirFornecedor && (
            <p className={s.nfeAviso} data-tom="amarelo">
              O emitente não parece ser o fornecedor do agendamento ({fornecedor}). Confira se é a nota certa.
            </p>
          )}
          {nota.outras > 0 && (
            <p className={s.nfeAviso} data-tom="amarelo">
              Há {nota.outras} outra(s) NF-e com o número {nota.numero} de outros emitentes no período; mostrando a mais parecida com o fornecedor.
            </p>
          )}
          {nota.semItens && nota.cancelada ? null : nota.semItens ? (
            <div className={s.nfeLinha}>
              <span>Nota encontrada; os itens ainda não foram baixados.</span>
              {botao('Baixar itens')}
            </div>
          ) : (
            <>
              {devolucao && !nota.cancelada && (
                <div className={s.nfeLinha}>
                  {marcados === null ? (
                    <button type="button" className={s.acaoLinha} onClick={() => setMarcados([])} title="Escolher itens desta nota para devolver ao fornecedor">
                      <Return size={14} /> Devolução de Item
                    </button>
                  ) : (
                    <>
                      <span>Marque os itens devolvidos e clique em Enviar.</span>
                      <button
                        type="button"
                        className={s.acaoLinha}
                        data-tom="verde"
                        disabled={!marcados.length}
                        onClick={() =>
                          router.push(`/agendamento/devolucoes?${new URLSearchParams({ chave: nota.chave, itens: marcados.join(','), agendamento: String(devolucao.agendamentoId) })}`)
                        }
                      >
                        <Send size={14} /> Enviar{marcados.length ? ` (${marcados.length})` : ''}
                      </button>
                      <button type="button" className={s.acaoLinha} onClick={() => setMarcados(null)}>
                        Cancelar
                      </button>
                    </>
                  )}
                </div>
              )}
              <TabelaItens nota={nota} marcados={marcados} onMarcar={setMarcados} />
            </>
          )}
          {nota.observacoes && (
            <p className={s.nfeObs} title={nota.observacoes}>
              <strong>Observações da nota:</strong> {nota.observacoes}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function TabelaItens({ nota, marcados, onMarcar }: { nota: NfeAgendamento; marcados: number[] | null; onMarcar: (m: number[]) => void }) {
  const comPedido = nota.itens.some((i) => i.pedido);
  const escolhendo = marcados !== null;
  const todos = escolhendo && marcados.length === nota.itens.length;
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className={s.notas}>
        <thead>
          <tr>
            {escolhendo && (
              <th>
                <input type="checkbox" checked={todos} onChange={() => onMarcar(todos ? [] : nota.itens.map((i) => i.nItem))} aria-label="Marcar todos os itens" />
              </th>
            )}
            <th data-num>Item</th>
            <th>Código</th>
            <th>EAN</th>
            <th>Descrição</th>
            <th data-num>Qtd</th>
            <th>Un</th>
            <th data-num>Valor unit.</th>
            <th data-num>Valor</th>
            {comPedido && <th>Pedido</th>}
          </tr>
        </thead>
        <tbody>
          {nota.itens.map((i) => (
            <tr key={i.nItem}>
              {escolhendo && (
                <td>
                  <input
                    type="checkbox"
                    checked={marcados.includes(i.nItem)}
                    onChange={(e) => onMarcar(e.target.checked ? [...marcados, i.nItem] : marcados.filter((x) => x !== i.nItem))}
                    aria-label={`Devolver o item ${i.nItem}`}
                  />
                </td>
              )}
              <td data-num>{i.nItem}</td>
              <td className="mono">{i.codigo ?? '—'}</td>
              <td className="mono">{i.ean ?? '—'}</td>
              <td>{i.descricao ?? '—'}</td>
              <td data-num>{qtd(i.quantidade)}</td>
              <td>{i.unidade ?? '—'}</td>
              <td data-num>{i.valorUnitario === null ? '—' : fmtNum(i.valorUnitario, 2)}</td>
              <td data-num>{i.valor === null ? '—' : fmtNum(i.valor, 2)}</td>
              {comPedido && <td className="mono">{[i.pedido, i.itemPedido].filter(Boolean).join(' / ') || '—'}</td>}
            </tr>
          ))}
        </tbody>
        {nota.itens.length > 1 && (
          <tfoot>
            <tr>
              <td colSpan={escolhendo ? 5 : 4}>{nota.itens.length} itens</td>
              <td colSpan={3}></td>
              <td data-num>{fmtNum(nota.itens.reduce((t, i) => t + (i.valor ?? 0), 0), 2)}</td>
              {comPedido && <td></td>}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
