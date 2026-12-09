'use client';

import { ChevronLeft, ChevronRight, DocumentSigned, Renew, RecentlyViewed } from '@carbon/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CampoData } from '@/components/comum/CampoData';
import p from '@/components/comum/painel.module.css';
import { CAMPOS_VALOR, totalizar, type LinhaMovimentacao, type NotaMovimentacao } from '@/lib/agendamento/movimentacao';
import { fmtData, INICIO_MOVIMENTACAO, somarDias } from '@/lib/agendamento/regras';
import s from '../agendamento.module.css';
import { useDadosAgendamento } from '../DadosAgendamento';
import { textoPausa, useAtualizacaoAtiva } from '../SincronizacaoWms';
import m from './movimentacao.module.css';

const moeda = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** A agenda do dia se atualiza a cada 2 min (só com a aba visível e no horário de atualização). */
const INTERVALO_MS = 120_000;

const MOTIVO: Record<Exclude<NotaMovimentacao['situacao'], 'ok'>, string> = {
  sem_nfe: 'NF-e ainda não chegou da contabilidade',
  sem_xml: 'valores da NF-e chegam na próxima busca (9h, 10h30, 12h, 15h, 16h ou 17h)',
  cancelada: 'NF-e cancelada',
};

interface Linha {
  nota: NotaMovimentacao;
  fornecedor: string;
  recebida: boolean;
}

/**
 * Relatório de Movimentação (03/12/2026): notas do dia no padrão do relatório do SIG. As linhas começam
 * cinza (vindas da agenda) e ficam normais quando o Recebimento marca a carga como recebida; não entregues
 * e canceladas não aparecem. O fiscal marca as linhas conferidas e gera o relatório para assinar.
 * Baixo consumo: uma leitura das NF-e por dia escolhido (e pelo botão Atualizar); a situação das cargas
 * vem da agenda já carregada, atualizada só para o dia.
 */
export function Movimentacao({ dataInicial, podeAssinar }: { dataInicial: string; podeAssinar: boolean }) {
  const router = useRouter();
  const { hoje, lista, garantir, atualizarPeriodo } = useDadosAgendamento();
  const ativa = useAtualizacaoAtiva();
  const [data, setData] = useState(dataInicial < INICIO_MOVIMENTACAO ? INICIO_MOVIMENTACAO : dataInicial);
  const [notas, setNotas] = useState<NotaMovimentacao[] | null>(null);
  const [erro, setErro] = useState('');
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());

  const doDia = useMemo(() => lista.filter((a) => a.dataAgenda === data), [lista, data]);
  // Muda quando entra/sai carga ou nota no dia: aí vale ler as NF-e de novo.
  const assinaturaDia = useMemo(
    () =>
      doDia
        .filter((a) => a.estado !== 'cancelado' && a.estado !== 'nao_entregue')
        .map((a) => `${a.id}:${a.notas.map((n) => n.nfNumero ?? '').join('|')}`)
        .sort()
        .join(','),
    [doDia],
  );

  const ler = useCallback(async (dia: string) => {
    setErro('');
    try {
      const r = await fetch(`/api/agendamento/movimentacao?data=${dia}`, { cache: 'no-store' });
      const j = (await r.json()) as { notas?: NotaMovimentacao[]; erro?: string };
      if (!r.ok || !j.notas) throw new Error(j.erro ?? 'Erro ao ler as NF-e.');
      setNotas(j.notas);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao ler as NF-e.');
    }
  }, []);

  useEffect(() => {
    garantir(data).catch(() => undefined);
  }, [data, garantir]);
  useEffect(() => {
    setNotas(null);
    setMarcadas(new Set());
  }, [data]);
  useEffect(() => {
    ler(data);
  }, [data, assinaturaDia, ler]);
  // Situação das cargas (recebida ou não): só o dia escolhido, de tempos em tempos.
  useEffect(() => {
    if (!ativa || data > hoje) return;
    const t = setInterval(() => atualizarPeriodo(data, data), INTERVALO_MS);
    return () => clearInterval(t);
  }, [ativa, data, hoje, atualizarPeriodo]);

  const porId = new Map(doDia.map((a) => [a.id, a]));
  const linhas: Linha[] = (notas ?? [])
    .flatMap((nota) => {
      const a = porId.get(nota.agendamentoId);
      if (!a || a.estado === 'cancelado' || a.estado === 'nao_entregue') return [];
      return [{ nota, fornecedor: nota.linha?.fornecedor || a.fornecedor.toUpperCase(), recebida: a.estado === 'recebido' }];
    })
    .sort((x, y) => x.fornecedor.localeCompare(y.fornecedor, 'pt-BR') || x.nota.nf.localeCompare(y.nota.nf, 'pt-BR', { numeric: true }));
  // Só administrador do Agendamento e Operador + Fiscal marcam e assinam; os outros só veem.
  const marcavel = (l: Linha) => podeAssinar && l.recebida && l.nota.situacao === 'ok' && !!l.nota.linha;
  const marcaveis = linhas.filter(marcavel);
  // Marcação só vale para linha que ainda pode ir ao relatório.
  const escolhidas = marcaveis.filter((l) => marcadas.has(l.nota.linha!.chave));
  const totais = totalizar(escolhidas.map((l) => l.nota.linha!));
  const todas = marcaveis.length > 0 && escolhidas.length === marcaveis.length;
  const recebidas = linhas.filter((l) => l.recebida).length;

  const alternar = (chave: string) =>
    setMarcadas((atual) => {
      const n = new Set(atual);
      if (n.has(chave)) n.delete(chave);
      else n.add(chave);
      return n;
    });
  const gerar = () => {
    const chaves = escolhidas.map((l) => l.nota.linha!.chave);
    router.push(`/agendamento/movimentacao/gerar?data=${data}&chaves=${chaves.join(',')}`);
  };
  const atualizar = () => {
    atualizarPeriodo(data, data);
    ler(data);
  };

  return (
    <main className={s.pagina}>
      <div className={s.cabecalho}>
        <div>
          <h1 className={s.titulo}>Relatório de movimentação</h1>
          <p className={s.sub}>
            Movimentação de compras do dia com os valores do XML da NF-e. As linhas ficam cinza até o Recebimento marcar a carga como recebida; marque as que o fiscal conferiu
            e gere o relatório para assinar.
          </p>
        </div>
        <div className={s.acoes}>
          <Link href="/agendamento/movimentacao/historico" className={p.botao}>
            <RecentlyViewed size={16} /> Histórico
          </Link>
        </div>
      </div>

      <section className={s.filtros} aria-label="Dia do recebimento">
        <label>
          <span className="rotulo">Dia do recebimento</span>
          <span className={s.navData}>
            <button className={s.navBotao} onClick={() => setData(somarDias(data, -1))} disabled={data <= INICIO_MOVIMENTACAO} aria-label="Dia anterior">
              <ChevronLeft size={16} />
            </button>
            <CampoData value={data} min={INICIO_MOVIMENTACAO} onChange={setData} aria-label="Dia do recebimento" />
            <button className={s.navBotao} onClick={() => setData(somarDias(data, 1))} aria-label="Próximo dia">
              <ChevronRight size={16} />
            </button>
            <span className={p.segmentado} style={{ marginTop: 0, marginLeft: 8 }}>
              <button aria-pressed={data === hoje} onClick={() => setData(hoje)}>
                Hoje
              </button>
            </span>
          </span>
        </label>
        <button className={p.botao} onClick={atualizar} style={{ marginLeft: 'auto' }}>
          <Renew size={16} /> Atualizar
        </button>
      </section>

      {erro && <div className={p.erro}>{erro}</div>}

      <section>
        <div className={s.tabelaCaixa} style={{ minHeight: 0, maxHeight: 'none' }}>
          <table className={`${s.tabela} ${m.tabela}`}>
            <thead>
              <tr>
                <th className={m.check}>
                  <input
                    type="checkbox"
                    checked={todas}
                    disabled={!marcaveis.length}
                    onChange={() => setMarcadas(todas ? new Set() : new Set(marcaveis.map((l) => l.nota.linha!.chave)))}
                    aria-label="Marcar todas as recebidas"
                  />
                </th>
                <th>Documento</th>
                <th>Emissão</th>
                <th>Fornecedor</th>
                <th>UF</th>
                <th data-num>Total dos produtos</th>
                <th data-num>ICMS</th>
                <th data-num>ICMS ST</th>
                <th data-num>IPI</th>
                <th data-num>Frete</th>
                <th data-num>Outras despesas</th>
                <th data-num>Descontos</th>
                <th data-num>Valor total</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, i) => {
                const v: LinhaMovimentacao | null = l.nota.linha;
                const ok = marcavel(l);
                return (
                  <tr key={`${l.nota.agendamentoId}-${l.nota.nf}-${i}`} data-pendente={!l.recebida || undefined}>
                    <td className={m.check}>
                      <input
                        type="checkbox"
                        checked={ok && marcadas.has(v!.chave)}
                        disabled={!ok}
                        title={ok ? undefined : !podeAssinar ? 'Só o administrador do Agendamento ou o Operador + Fiscal marca e assina o relatório' : !l.recebida ? 'Só dá para marcar depois que o Recebimento marcar a carga como recebida' : l.nota.situacao !== 'ok' ? `Ainda não dá para marcar: ${MOTIVO[l.nota.situacao]}` : undefined}
                        onChange={() => ok && alternar(v!.chave)}
                        aria-label={`Incluir a NF ${l.nota.nf} no relatório`}
                      />
                    </td>
                    <td className="mono">
                      {v?.documento ?? l.nota.nf}
                      {l.nota.relatada && (
                        <span className={m.relatada} title="Esta NF já está num relatório assinado deste dia">
                          No relatório
                        </span>
                      )}
                    </td>
                    <td>{v ? fmtData(v.emissao) : ''}</td>
                    <td className={m.fornecedor} title={l.fornecedor}>
                      {l.fornecedor}
                      {!l.recebida && <span className={m.aviso}>aguardando recebimento</span>}
                      {l.nota.situacao !== 'ok' && (
                        <span className={m.aviso} data-tom={l.nota.situacao === 'cancelada' ? 'vermelho' : undefined}>
                          {MOTIVO[l.nota.situacao]}
                        </span>
                      )}
                    </td>
                    <td>{v?.uf ?? ''}</td>
                    {v && l.nota.situacao === 'ok' ? (
                      <>
                        <td data-num>{moeda(v.produtos)}</td>
                        <td data-num>{moeda(v.icms)}</td>
                        <td data-num>{moeda(v.icmsSt)}</td>
                        <td data-num>{moeda(v.ipiNaoApro)}</td>
                        <td data-num>{moeda(v.frete)}</td>
                        <td data-num>{moeda(v.outras)}</td>
                        <td data-num>{moeda(v.descontos)}</td>
                        <td data-num>{moeda(v.total)}</td>
                      </>
                    ) : (
                      <td colSpan={8} />
                    )}
                  </tr>
                );
              })}
            </tbody>
            {escolhidas.length > 0 && (
              <tfoot>
                <tr>
                  <td />
                  <td colSpan={4}>Marcadas: {escolhidas.length}</td>
                  {CAMPOS_VALOR.filter((c) => c !== 'icmsNaoApro' && c !== 'ipi').map((c) => (
                    <td key={c} data-num>
                      {moeda(totais[c])}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
          {notas === null && !erro && <div className={s.vazio}>Lendo as NF-e do dia…</div>}
          {notas !== null && linhas.length === 0 && <div className={s.vazio}>Nenhuma nota agendada para este dia.</div>}
        </div>
        <div className={m.barraAcoes} style={{ marginTop: 8 }}>
          <p className={s.rodapeTabela} style={{ margin: 0 }}>
            {linhas.length} nota(s) no dia, {recebidas} recebida(s). Só dá para marcar as notas recebidas cujos valores da NF-e já vieram da contabilidade (o robô busca às 9h, 10h30, 12h, 15h, 16h e 17h). Primeiro dia do relatório:{' '}
            {fmtData(INICIO_MOVIMENTACAO)}.{textoPausa(ativa)}
          </p>
          <button className={p.botaoPrim} onClick={gerar} disabled={!escolhidas.length}>
            <DocumentSigned size={16} /> Gerar relatório ({escolhidas.length})
          </button>
        </div>
      </section>
    </main>
  );
}
