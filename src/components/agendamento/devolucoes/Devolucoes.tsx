'use client';

import { ArrowLeft, Checkmark, Close, DocumentPdf, Printer, Search, TrashCan } from '@carbon/icons-react';
import { useRouter } from 'next/navigation';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { CampoData } from '@/components/comum/CampoData';
import p from '@/components/comum/painel.module.css';
import { descricaoCurta, fmtQtd, type Devolucao, type ItemParaDevolver, type MarcaDevolucao, type NotaDevolucao } from '@/lib/agendamento/devolucoes';
import { fmtData, somarDias } from '@/lib/agendamento/regras';
import s from '../agendamento.module.css';
import m from '../movimentacao/movimentacao.module.css';
import { DocumentoDevolucao } from './DocumentoDevolucao';
import d from './devolucoes.module.css';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
/** Mais nova primeiro (lista de liberadas). */
const maisNova = (x: Devolucao, y: Devolucao) => y.data.localeCompare(x.data) || y.id - x.id;
/** Mais antiga primeiro (aguardando liberação: a que espera há mais tempo fica em cima). */
const maisAntiga = (x: Devolucao, y: Devolucao) => x.data.localeCompare(y.data) || x.id - y.id;

/** Itens escolhidos no Recebimento, para o pop-up (montado no servidor a partir da NF-e). */
export interface DevolucaoNova {
  chave: string;
  nf: number;
  fornecedor: string;
  agendamentoId: number | null;
  itens: ItemParaDevolver[];
}

/** Agendamento registra e pega o PDF depois de liberado; Fiscal avalia e libera (10/12/2026). */
export type ModoDevolucoes = 'agendamento' | 'fiscal';

/**
 * Devoluções (04/12/2026), no Agendamento e no Fiscal (10/12/2026). Em cima, todas as que aguardam liberação (sem
 * filtro de data); embaixo, as liberadas no período. No Fiscal, marcar Liberado faz a devolução descer para a lista
 * de baixo (e avisa o Agendamento); no Agendamento as marcas só aparecem. Vindo do Recebimento, o Agendamento abre o
 * pop-up com os itens já preenchidos. O PDF abre na própria tela para ver e imprimir (Salvar como PDF).
 */
export function Devolucoes({
  modo,
  hoje,
  podeEditar,
  podeAnalisar,
  nova,
  erroNova,
  dataAviso,
}: {
  modo: ModoDevolucoes;
  hoje: string;
  /** Vindo do sino (07/12/2026): o filtro inicial inclui este dia. */
  dataAviso: string | null;
  /** Registrar e apagar (operador e administrador do Agendamento, só na tela do Agendamento). */
  podeEditar: boolean;
  /** Marca Avaliado e Liberado (Fiscal, só na tela do Fiscal). */
  podeAnalisar: boolean;
  nova: DevolucaoNova | null;
  erroNova: string;
}) {
  const router = useRouter();
  const inicio = somarDias(hoje, -30);
  const [de, setDe] = useState(dataAviso && dataAviso < inicio ? dataAviso : inicio);
  const [ate, setAte] = useState(dataAviso && dataAviso > hoje ? dataAviso : hoje);
  const [aguardando, setAguardando] = useState<Devolucao[] | null>(null);
  const [liberadas, setLiberadas] = useState<Devolucao[] | null>(null);
  const [erro, setErro] = useState(erroNova);
  const [popup, setPopup] = useState<DevolucaoNova | null>(nova);
  const [aberta, setAberta] = useState<{ devolucao: Devolucao; nota: NotaDevolucao | null; avisoSig: string } | null>(null);
  const [ocupado, setOcupado] = useState<number | null>(null);

  const ler = async (consulta: string) => {
    const r = await fetch(`/api/agendamento/devolucoes?${consulta}`, { cache: 'no-store' });
    const j = (await r.json()) as { devolucoes?: Devolucao[]; erro?: string };
    if (!r.ok || !j.devolucoes) throw new Error(j.erro ?? 'Erro ao ler as devoluções.');
    return j.devolucoes;
  };
  const buscarAguardando = useCallback(async () => {
    try {
      setAguardando(await ler('aguardando=1'));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao ler as devoluções.');
      setAguardando([]);
    }
  }, []);
  const buscar = useCallback(async (de: string, ate: string) => {
    setLiberadas(null);
    try {
      setLiberadas(await ler(`de=${de}&ate=${ate}&liberadas=1`));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao ler as devoluções.');
      setLiberadas([]);
    }
  }, []);
  useEffect(() => {
    buscarAguardando();
    buscar(de, ate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Tira ?chave=&itens= do endereço: recarregar a página não reabre o pop-up. */
  const limparEndereco = () => router.replace(`/${modo}/devolucoes`, { scroll: false });

  const salvou = () => {
    setPopup(null);
    limparEndereco();
    // Devolução nova ainda não está liberada: entra na tabela de cima.
    buscarAguardando();
  };

  const abrirPdf = async (id: number) => {
    setErro('');
    setOcupado(id);
    try {
      const r = await fetch(`/api/agendamento/devolucoes?id=${id}`, { cache: 'no-store' });
      const j = (await r.json()) as { devolucao?: Devolucao; nota?: NotaDevolucao | null; avisoSig?: string; erro?: string };
      if (!r.ok || !j.devolucao) throw new Error(j.erro ?? 'Erro ao abrir a devolução.');
      setAberta({ devolucao: j.devolucao, nota: j.nota ?? null, avisoSig: j.avisoSig ?? '' });
      window.scrollTo(0, 0);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao abrir a devolução.');
    } finally {
      setOcupado(null);
    }
  };

  const apagar = async (x: Devolucao) => {
    const itens = x.itens.map((i) => descricaoCurta(i.descricao)).join(', ');
    if (!window.confirm(`Apagar a devolução de ${fmtData(x.data)} da NF ${x.nf ?? '—'} (${itens})? Não dá para desfazer.`)) return;
    setErro('');
    setOcupado(x.id);
    try {
      const r = await fetch(`/api/agendamento/devolucoes?id=${x.id}`, { method: 'DELETE' });
      const j = (await r.json()) as { ok?: boolean; erro?: string };
      if (!r.ok || !j.ok) throw new Error(j.erro ?? 'Erro ao apagar a devolução.');
      setAguardando((l) => (l ?? []).filter((y) => y.id !== x.id));
      setLiberadas((l) => (l ?? []).filter((y) => y.id !== x.id));
      setAberta(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao apagar a devolução.');
    } finally {
      setOcupado(null);
    }
  };

  /**
   * Avaliado (analisada) e Liberado (liberada), marcados pelo Fiscal. Liberado desce a devolução para a lista de baixo
   * (se a data estiver no período); tirar o Liberado devolve para a de cima.
   */
  const marcar = async (x: Devolucao, marca: MarcaDevolucao, valor: boolean) => {
    setErro('');
    setOcupado(x.id);
    try {
      const r = await fetch(`/api/agendamento/devolucoes?id=${x.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [marca]: valor }) });
      const j = (await r.json()) as { devolucao?: Devolucao; erro?: string };
      if (!r.ok || !j.devolucao) throw new Error(j.erro ?? 'Erro ao marcar a devolução.');
      const nova = j.devolucao;
      const fora = (l: Devolucao[] | null) => (l ?? []).filter((y) => y.id !== x.id);
      if (nova.liberadaEm) {
        setAguardando(fora);
        setLiberadas((l) => (nova.data >= de && nova.data <= ate ? [...fora(l), nova].sort(maisNova) : fora(l)));
      } else {
        setLiberadas(fora);
        setAguardando((l) => [...fora(l), nova].sort(maisAntiga));
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao marcar a devolução.');
    } finally {
      setOcupado(null);
    }
  };

  if (aberta) {
    const x = aberta.devolucao;
    return (
      <main className={`${s.pagina} ${m.paginaDoc}`}>
        <div className={s.cabecalho} data-nao-imprimir>
          <div>
            <h1 className={s.titulo}>Devolução de {fmtData(x.data)} · NF {x.nf ?? '—'}</h1>
            <p className={s.sub}>
              {x.fornecedor} · registrada por {x.usuarioNome || '—'}. Para gerar o PDF, clique em Imprimir e escolha Salvar como PDF.
            </p>
          </div>
          <div className={s.acoes}>
            <button className={p.botao} onClick={() => setAberta(null)}>
              <ArrowLeft size={16} /> Voltar às devoluções
            </button>
            <button className={p.botaoPrim} onClick={() => window.print()} disabled={!aberta.nota}>
              <Printer size={16} /> Imprimir
            </button>
          </div>
        </div>
        {aberta.avisoSig && (
          <p className={p.dica} data-nao-imprimir>
            {aberta.avisoSig}
          </p>
        )}
        {aberta.nota ? (
          <DocumentoDevolucao devolucao={x} nota={aberta.nota} />
        ) : (
          <div className={p.erro}>A NF-e desta devolução não está mais no banco; não dá para montar o PDF.</div>
        )}
      </main>
    );
  }

  const tabela = { podeEditar, podeAnalisar, ocupado, modo, onPdf: abrirPdf, onApagar: apagar, onMarcar: marcar };

  return (
    <main className={s.pagina}>
      <div className={s.cabecalho}>
        <div>
          <h1 className={s.titulo}>Devoluções</h1>
          <p className={s.sub}>
            {modo === 'fiscal'
              ? 'Devoluções registradas pelo Recebimento. Marque Avaliado e depois Liberado: a devolução desce para a lista de liberadas e o Agendamento é avisado.'
              : 'Itens devolvidos ao fornecedor. Para registrar, abra os itens da NF no Recebimento e clique em Devolução de Item. O Fiscal avalia e libera; quando liberar, o aviso chega no sino.'}
          </p>
        </div>
      </div>

      {erro && <div className={p.erro}>{erro}</div>}

      <h2 className={d.tituloTabela}>
        {modo === 'fiscal' ? 'Aguardando liberação' : 'Enviadas, aguardando liberação'}
        {aguardando && <span className={d.contagem}>{aguardando.length}</span>}
      </h2>
      <TabelaDevolucoes lista={aguardando} vazio="Nenhuma devolução aguardando liberação." lendo="Lendo as devoluções…" {...tabela} />

      <h2 className={d.tituloTabela}>Liberadas</h2>
      <form
        className={s.filtros}
        aria-label="Período das liberadas"
        onSubmit={(e) => {
          e.preventDefault();
          setErro('');
          if (de && ate && ate >= de) buscar(de, ate);
          else setErro('A data final precisa ser igual ou depois da inicial.');
        }}
      >
        <label>
          <span className="rotulo">Data inicial</span>
          <CampoData value={de} onChange={setDe} aria-label="Data inicial" />
        </label>
        <label>
          <span className="rotulo">Data final</span>
          <CampoData value={ate} onChange={setAte} aria-label="Data final" />
        </label>
        <button type="submit" className={p.botao}>
          <Search size={16} /> Buscar
        </button>
      </form>
      <TabelaDevolucoes lista={liberadas} vazio="Nenhuma devolução liberada neste período." lendo="Lendo as devoluções…" {...tabela} />

      {popup && (
        <PopupDevolucao
          nova={popup}
          hoje={hoje}
          onFechar={() => {
            setPopup(null);
            limparEndereco();
          }}
          onSalvou={salvou}
        />
      )}
    </main>
  );
}

/** Uma das duas tabelas (aguardando liberação ou liberadas): uma linha por item, cabeçalho da devolução na primeira. */
function TabelaDevolucoes({
  lista,
  vazio,
  lendo,
  modo,
  podeEditar,
  podeAnalisar,
  ocupado,
  onPdf,
  onApagar,
  onMarcar,
}: {
  lista: Devolucao[] | null;
  vazio: string;
  lendo: string;
  modo: ModoDevolucoes;
  podeEditar: boolean;
  podeAnalisar: boolean;
  ocupado: number | null;
  onPdf: (id: number) => void;
  onApagar: (x: Devolucao) => void;
  onMarcar: (x: Devolucao, marca: MarcaDevolucao, valor: boolean) => void;
}) {
  const semPermissao = modo === 'fiscal' ? 'Só o operador ou o administrador do Fiscal marca.' : 'Marcado pelo Fiscal.';
  return (
    <div className={`${s.tabelaCaixa} ${d.caixaTabela}`} style={{ minHeight: 0, maxHeight: 'none' }}>
      <table className={s.tabela}>
        <thead>
          <tr>
            <th>Data da devolução</th>
            <th>NF</th>
            <th>Fornecedor</th>
            <th>Item</th>
            <th data-num>Quantidade</th>
            <th>Unidade</th>
            <th>Motivo</th>
            <th aria-label="Ações" />
            <th className={d.colAnalisada}>Avaliado</th>
            <th className={d.colAnalisada}>Liberado</th>
          </tr>
        </thead>
        <tbody>
          {(lista ?? []).map((x) => (
            <Fragment key={x.id}>
              {x.itens.map((i, n) => (
                <tr key={i.nItem} className={n === 0 ? d.primeiraLinha : undefined}>
                  <td>{n === 0 ? fmtData(x.data) : ''}</td>
                  <td className="mono">{n === 0 ? (x.nf ?? '—') : ''}</td>
                  <td className={d.texto} title={x.fornecedor}>
                    {n === 0 ? x.fornecedor : ''}
                  </td>
                  <td className={d.texto} title={i.descricao}>
                    {descricaoCurta(i.descricao)}
                  </td>
                  <td data-num>{fmtQtd(i.quantidade)}</td>
                  <td>{i.unidade}</td>
                  <td className={d.texto} title={i.motivo}>
                    {i.motivo}
                  </td>
                  <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                    {n === 0 && (
                      <>
                        <button className={p.botao} onClick={() => onPdf(x.id)} disabled={ocupado !== null}>
                          <DocumentPdf size={16} /> Ver PDF
                        </button>
                        {podeEditar && (
                          <>
                            {' '}
                            <button className={p.botao} onClick={() => onApagar(x)} disabled={ocupado !== null} aria-label={`Apagar a devolução de ${fmtData(x.data)}`} title="Apagar">
                              <TrashCan size={16} />
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </td>
                  <td className={d.colAnalisada}>
                    {n === 0 && (
                      <input
                        type="checkbox"
                        checked={!!x.analisadaEm}
                        // Com Liberado marcado, o Avaliado fica travado (desmarque Liberado antes).
                        disabled={!podeAnalisar || ocupado !== null || !!x.liberadaEm}
                        onChange={(e) => onMarcar(x, 'analisada', e.target.checked)}
                        title={
                          x.analisadaEm
                            ? `Avaliado por ${x.analisadaPorNome || '—'} em ${quando(x.analisadaEm)}`
                            : podeAnalisar
                              ? 'Marcar como avaliado'
                              : `Ainda não avaliado. ${semPermissao}`
                        }
                        aria-label={`Devolução de ${fmtData(x.data)} da NF ${x.nf ?? '—'} avaliada`}
                      />
                    )}
                  </td>
                  <td className={d.colAnalisada}>
                    {n === 0 && (
                      <input
                        type="checkbox"
                        checked={!!x.liberadaEm}
                        // Só libera o que já foi avaliado.
                        disabled={!podeAnalisar || ocupado !== null || !x.analisadaEm}
                        onChange={(e) => onMarcar(x, 'liberada', e.target.checked)}
                        title={
                          x.liberadaEm
                            ? `Liberado por ${x.liberadaPorNome || '—'} em ${quando(x.liberadaEm)}`
                            : !podeAnalisar
                              ? `Ainda não liberado. ${semPermissao}`
                              : x.analisadaEm
                                ? 'Marcar como liberado'
                                : 'Marque Avaliado antes de Liberado.'
                        }
                        aria-label={`Devolução de ${fmtData(x.data)} da NF ${x.nf ?? '—'} liberada`}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
      {lista === null && <div className={s.vazio}>{lendo}</div>}
      {lista !== null && lista.length === 0 && <div className={s.vazio}>{vazio}</div>}
    </div>
  );
}

/** Pop-up da nova devolução: itens já preenchidos; quantidade, unidade (sugere a da nota) e motivo por item. */
function PopupDevolucao({ nova, hoje, onFechar, onSalvou }: { nova: DevolucaoNova; hoje: string; onFechar: () => void; onSalvou: () => void }) {
  const [data, setData] = useState(hoje);
  const [linhas, setLinhas] = useState(() => nova.itens.map((i) => ({ ...i, quantidade: '', unidadeDev: i.unidade, motivo: '' })));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const mudar = (n: number, campo: 'quantidade' | 'unidadeDev' | 'motivo', v: string) => setLinhas((l) => l.map((x, i) => (i === n ? { ...x, [campo]: v } : x)));

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    const itens = linhas.map((l) => ({ nItem: l.nItem, quantidade: Number(l.quantidade.replace(/\./g, '').replace(',', '.')), unidade: l.unidadeDev.trim(), motivo: l.motivo.trim() }));
    const falta = itens.findIndex((i) => !(i.quantidade > 0) || !i.unidade || !i.motivo);
    if (!data) return setErro('Informe a data da devolução.');
    if (falta >= 0) return setErro(`Preencha quantidade, unidade e motivo de ${descricaoCurta(linhas[falta].descricao)}.`);
    setSalvando(true);
    try {
      const r = await fetch('/api/agendamento/devolucoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data, chave: nova.chave, agendamentoId: nova.agendamentoId, itens }),
      });
      const j = (await r.json()) as { id?: number; erro?: string };
      if (!r.ok || !j.id) throw new Error(j.erro ?? 'Erro ao salvar a devolução.');
      onSalvou();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar a devolução.');
      setSalvando(false);
    }
  };

  return (
    <div className={m.modalFundo} onMouseDown={(e) => e.target === e.currentTarget && !salvando && onFechar()}>
      <form className={`${m.modal} ${d.modal}`} role="dialog" aria-modal="true" aria-labelledby="titulo-devolucao" onSubmit={salvar} noValidate>
        <h2 id="titulo-devolucao">Devolução de item · NF {nova.nf}</h2>
        <p>{nova.fornecedor}</p>
        <label className={d.campoData}>
          <span className="rotulo">Data da devolução</span>
          <CampoData value={data} onChange={setData} aria-label="Data da devolução" />
        </label>
        <div className={d.tabelaPopup}>
          <table className={`${s.tabela} ${d.tabelaFixa}`}>
            <colgroup>
              <col />
              <col style={{ width: 110 }} />
              <col style={{ width: 90 }} />
              <col style={{ width: 280 }} />
            </colgroup>
            <thead>
              <tr>
                <th>Itens</th>
                <th data-num>Quantidade</th>
                <th>Unidade</th>
                <th>Motivo</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, n) => (
                <tr key={l.nItem}>
                  <td className={d.itemPopup} title={l.descricao}>
                    {descricaoCurta(l.descricao)}
                    <span className={`${p.dica} ${d.refItem}`}>
                      {l.codigo ? `${l.codigo} · ` : ''}na nota: {fmtQtd(l.quantidadeNota)} {l.unidade}
                    </span>
                  </td>
                  <td>
                    <input className={d.qtd} inputMode="decimal" value={l.quantidade} onChange={(e) => mudar(n, 'quantidade', e.target.value)} aria-label={`Quantidade de ${l.descricao}`} autoFocus={n === 0} />
                  </td>
                  <td>
                    <input value={l.unidadeDev} onChange={(e) => mudar(n, 'unidadeDev', e.target.value.toUpperCase())} aria-label={`Unidade de ${l.descricao}`} maxLength={20} />
                  </td>
                  <td>
                    <input value={l.motivo} onChange={(e) => mudar(n, 'motivo', e.target.value)} aria-label={`Motivo de ${l.descricao}`} maxLength={500} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {erro && <div className={p.erro}>{erro}</div>}
        <div className={m.modalAcoes}>
          <button type="button" className={p.botao} onClick={onFechar} disabled={salvando}>
            <Close size={16} /> Cancelar
          </button>
          <button type="submit" className={p.botaoPrim} disabled={salvando}>
            <Checkmark size={16} /> {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </div>
  );
}
