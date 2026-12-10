'use client';

import { ArrowLeft, DocumentSigned, Printer, Search, TrashCan, View } from '@carbon/icons-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { CampoData } from '@/components/comum/CampoData';
import p from '@/components/comum/painel.module.css';
import type { DiaAguardando, RelatorioMovimentacao } from '@/lib/agendamento/movimentacao';
import { fmtData, INICIO_MOVIMENTACAO, somarDias } from '@/lib/agendamento/regras';
import s from '../agendamento.module.css';
import { CampoAssinatura } from './CampoAssinatura';
import { DocumentoMovimentacao } from './DocumentoMovimentacao';
import m from './movimentacao.module.css';

const moeda = (n: number) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * Histórico do Relatório de Movimentação (03/12/2026): relatórios assinados do período (data inicial e final).
 * A lista traz só o resumo; o relatório completo (linhas e assinatura) é lido ao clicar em Ver, para
 * pré-visualizar ou imprimir exatamente como foi assinado. Apagar (com confirmação) tira do histórico; quem é só
 * leitor não apaga. Desde 10/12/2026 mostra também os dias até ontem com nota recebida e sem relatório ("Aguardando
 * relatório"), até alguém assinar. No Agendamento (base null) a tela é só o histórico, para consulta; no Fiscal
 * (base = /fiscal/movimentacao) volta para o relatório do dia e o dia aguardando abre direto nele.
 */
export function HistoricoMovimentacao({ hoje, podeEditar, base }: { hoje: string; podeEditar: boolean; base: string | null }) {
  const inicio = somarDias(hoje, -30) < INICIO_MOVIMENTACAO ? INICIO_MOVIMENTACAO : somarDias(hoje, -30);
  const [de, setDe] = useState(inicio);
  const [ate, setAte] = useState(hoje);
  const [lista, setLista] = useState<RelatorioMovimentacao[] | null>(null);
  const [aguardando, setAguardando] = useState<DiaAguardando[]>([]);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState<RelatorioMovimentacao | null>(null);
  const [abrindo, setAbrindo] = useState<number | null>(null);

  const buscar = useCallback(async (d: string, a: string) => {
    setErro('');
    setLista(null);
    try {
      const r = await fetch(`/api/agendamento/movimentacao/historico?de=${d}&ate=${a}`, { cache: 'no-store' });
      const j = (await r.json()) as { relatorios?: RelatorioMovimentacao[]; aguardando?: DiaAguardando[]; erro?: string };
      if (!r.ok || !j.relatorios) throw new Error(j.erro ?? 'Erro ao ler o histórico.');
      setLista(j.relatorios);
      setAguardando(j.aguardando ?? []);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao ler o histórico.');
      setLista([]);
    }
  }, []);
  useEffect(() => {
    buscar(inicio, hoje);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const abrir = async (id: number, imprimir: boolean) => {
    setErro('');
    setAbrindo(id);
    try {
      const r = await fetch(`/api/agendamento/movimentacao/historico?id=${id}`);
      const j = (await r.json()) as { relatorio?: RelatorioMovimentacao; erro?: string };
      if (!r.ok || !j.relatorio) throw new Error(j.erro ?? 'Erro ao abrir o relatório.');
      setAberto(j.relatorio);
      if (imprimir) setTimeout(() => window.print(), 300);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao abrir o relatório.');
    } finally {
      setAbrindo(null);
    }
  };

  const apagar = async (r: RelatorioMovimentacao) => {
    if (!window.confirm(`Apagar o relatório de ${fmtData(r.data_de)} assinado por ${r.fiscal_nome} em ${hora(r.gerado_em)}? Não dá para desfazer.`)) return;
    setErro('');
    setAbrindo(r.id);
    try {
      const resp = await fetch(`/api/agendamento/movimentacao/historico?id=${r.id}`, { method: 'DELETE' });
      const j = (await resp.json()) as { ok?: boolean; erro?: string };
      if (!resp.ok || !j.ok) throw new Error(j.erro ?? 'Erro ao apagar o relatório.');
      setLista((l) => (l ?? []).filter((x) => x.id !== r.id));
      setAberto(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao apagar o relatório.');
    } finally {
      setAbrindo(null);
    }
  };

  if (aberto) {
    return (
      <main className={`${s.pagina} ${m.paginaDoc}`}>
        <div className={s.cabecalho} data-nao-imprimir>
          <div>
            <h1 className={s.titulo}>Relatório de movimentação de {fmtData(aberto.data_de)}</h1>
            <p className={s.sub}>
              Assinado por {aberto.fiscal_nome} em {hora(aberto.gerado_em)}. {aberto.quantidade} nota(s), {moeda(aberto.valor_total)}.
            </p>
          </div>
          <div className={s.acoes}>
            <button className={p.botao} onClick={() => setAberto(null)}>
              <ArrowLeft size={16} /> Voltar ao histórico
            </button>
            {podeEditar && (
              <button className={p.botao} onClick={() => apagar(aberto)} disabled={abrindo !== null}>
                <TrashCan size={16} /> Apagar
              </button>
            )}
            <button className={p.botaoPrim} onClick={() => window.print()}>
              <Printer size={16} /> Imprimir
            </button>
          </div>
        </div>
        <DocumentoMovimentacao
          linhas={aberto.linhas ?? []}
          totais={aberto.totais!}
          de={aberto.data_de}
          ate={aberto.data_ate}
          usuarioNome={aberto.usuario_nome}
          geradoEm={aberto.gerado_em}
          assinatura={<CampoAssinatura editavel={false} imagem={aberto.assinatura} nome={aberto.fiscal_nome} />}
        />
      </main>
    );
  }

  return (
    <main className={s.pagina}>
      <div className={s.cabecalho}>
        <div>
          <h1 className={s.titulo}>Histórico de relatórios de movimentação</h1>
          <p className={s.sub}>
            Relatórios assinados, pelo dia do recebimento. Clique em Ver para pré-visualizar ou em Imprimir. Os dias até ontem com nota recebida e sem relatório aparecem como
            Aguardando relatório{base ? '.' : ' até o Fiscal assinar.'}
          </p>
        </div>
        {base && (
          <div className={s.acoes}>
            <Link href={base} className={p.botao}>
              <ArrowLeft size={16} /> Voltar
            </Link>
          </div>
        )}
      </div>

      <form
        className={s.filtros}
        aria-label="Período"
        onSubmit={(e) => {
          e.preventDefault();
          if (de && ate && ate >= de) buscar(de, ate);
          else setErro('A data final precisa ser igual ou depois da inicial.');
        }}
      >
        <label>
          <span className="rotulo">Data inicial</span>
          <CampoData value={de} min={INICIO_MOVIMENTACAO} onChange={setDe} aria-label="Data inicial" />
        </label>
        <label>
          <span className="rotulo">Data final</span>
          <CampoData value={ate} min={INICIO_MOVIMENTACAO} onChange={setAte} aria-label="Data final" />
        </label>
        <button type="submit" className={p.botao}>
          <Search size={16} /> Buscar
        </button>
      </form>

      {erro && <div className={p.erro}>{erro}</div>}

      <div className={`${s.tabelaCaixa} ${m.listaHistorico}`} style={{ minHeight: 0, maxHeight: 'none' }}>
        <table className={s.tabela}>
          <thead>
            <tr>
              <th>Dia do recebimento</th>
              <th>Assinado em</th>
              <th>Fiscal</th>
              <th>Gerado por</th>
              <th data-num>Notas</th>
              <th data-num>Valor total</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lista !== null &&
              aguardando.map((a) => (
                <tr key={`aguardando-${a.data}`} className={m.linhaAguardando}>
                  <td>{fmtData(a.data)}</td>
                  <td colSpan={3}>
                    <span className={m.aguardando}>Aguardando relatório</span>
                  </td>
                  <td data-num>{a.notas}</td>
                  <td />
                  <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                    {base && (
                      <Link href={`${base}?data=${a.data}`} className={p.botao}>
                        <DocumentSigned size={16} /> Abrir o dia
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            {(lista ?? []).map((r) => (
              <tr key={r.id}>
                <td>{fmtData(r.data_de)}</td>
                <td>{hora(r.gerado_em)}</td>
                <td>{r.fiscal_nome}</td>
                <td>{r.usuario_nome}</td>
                <td data-num>{r.quantidade}</td>
                <td data-num>{moeda(r.valor_total)}</td>
                <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                  <button className={p.botao} onClick={() => abrir(r.id, false)} disabled={abrindo !== null}>
                    <View size={16} /> Ver
                  </button>{' '}
                  <button className={p.botao} onClick={() => abrir(r.id, true)} disabled={abrindo !== null}>
                    <Printer size={16} /> Imprimir
                  </button>
                  {podeEditar && (
                    <>
                      {' '}
                      <button className={p.botao} onClick={() => apagar(r)} disabled={abrindo !== null} aria-label={`Apagar o relatório de ${fmtData(r.data_de)}`} title="Apagar">
                        <TrashCan size={16} />
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {lista === null && <div className={s.vazio}>Lendo o histórico…</div>}
        {lista !== null && lista.length === 0 && !aguardando.length && !erro && <div className={s.vazio}>Nenhum relatório assinado neste período.</div>}
      </div>
    </main>
  );
}
