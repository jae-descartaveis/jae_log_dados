'use client';

import { Search } from '@carbon/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { Descarte, LinhaArquivo } from '@/lib/clientes/arquivo';
import { NOME_ETAPA, REGRA_GUARDA, cidadeUf, codigo, concluida, dataCurta, fmtDoc } from '@/lib/clientes/tipos';
import s from './clientes.module.css';

type Situacao = 'concluidas' | 'cadastrada_sig' | 'recusada' | 'andamento' | 'todas';
type Atalho = '' | 'compilar' | 'compiladas';

const SITUACOES: { id: Situacao; rotulo: string; f: (x: LinhaArquivo) => boolean }[] = [
  { id: 'concluidas', rotulo: 'Concluídas', f: (x) => concluida(x.etapa) },
  { id: 'cadastrada_sig', rotulo: 'Cadastradas no SIG', f: (x) => x.etapa === 'cadastrada_sig' },
  { id: 'recusada', rotulo: 'Recusadas', f: (x) => x.etapa === 'recusada' },
  { id: 'andamento', rotulo: 'Em andamento', f: (x) => !concluida(x.etapa) },
  { id: 'todas', rotulo: 'Todas', f: () => true },
];

const DIA = 86_400_000;
const mb = (b: number) => `${(b / 1024 / 1024).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
const gb = (b: number) =>
  b >= 1024 ** 3 ? `${(b / 1024 ** 3).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} GB` : mb(b);


/**
 * Arquivo do Cadastro de Clientes (0062): todas as solicitações com documentos guardados e o prazo de guarda de
 * cada uma. Só cadastro e administradores (o banco confere). O detalhe abre a solicitação com os documentos.
 */
export function ArquivoClientes({ linhas, descartes, agora }: { linhas: LinhaArquivo[]; descartes: Descarte[]; agora: number }) {
  const router = useRouter();
  const [situacao, setSituacao] = useState<Situacao>('concluidas');
  const [atalho, setAtalho] = useState<Atalho>('');
  const [busca, setBusca] = useState('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');

  // Compila em até 15 dias (ou já passou e a rotina faz na próxima noite), ou foi substituída.
  const aCompilar = (x: LinhaArquivo) => x.substituidaPor !== null || (!x.compiladaEm && !!x.compilarEm && new Date(x.compilarEm).getTime() - agora <= 15 * DIA);

  const visiveis = useMemo(() => {
    const sit = SITUACOES.find((x) => x.id === situacao) ?? SITUACOES[0];
    const termo = busca.trim().toLowerCase();
    const termoDoc = termo.replace(/[.\-/\s]/g, '');
    return linhas.filter((x) => {
      if (!sit.f(x)) return false;
      if (atalho === 'compilar' && !aCompilar(x)) return false;
      if (atalho === 'compiladas' && !x.compiladaEm) return false;
      const dia = (x.concluidaEm ?? '').slice(0, 10);
      if ((de || ate) && !dia) return false;
      if (de && dia < de) return false;
      if (ate && dia > ate) return false;
      if (!termo) return true;
      return (
        [x.razao, x.fantasia, x.vendedor, codigo(x.numero), x.cidade, x.codigoSig].join(' ').toLowerCase().includes(termo) ||
        (termoDoc.length > 0 && x.doc.toLowerCase().includes(termoDoc))
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas, situacao, atalho, busca, de, ate]);

  const totalArquivos = linhas.reduce((t, x) => t + x.qtdArquivos, 0);
  const totalBytes = linhas.reduce((t, x) => t + x.bytes, 0);
  const qtdCompilar = linhas.filter(aCompilar).length;
  const qtdCompiladas = linhas.filter((x) => x.compiladaEm).length;
  const kpis = [
    { rot: 'Solicitações no Arquivo', val: linhas.length.toLocaleString('pt-BR'), ctx: `${linhas.filter((x) => concluida(x.etapa)).length} concluídas` },
    { rot: 'Documentos guardados', val: totalArquivos.toLocaleString('pt-BR'), ctx: gb(totalBytes) },
    { rot: 'Compilam em 15 dias', val: String(qtdCompilar), ctx: 'viram resumo ou são substituídas', atencao: qtdCompilar > 0 },
    { rot: 'Compiladas', val: String(qtdCompiladas), ctx: 'só o resumo, sem documentos' },
  ];

  return (
    <div className={s.pagina}>
      <div>
        <h1 className={s.titulo}>Arquivo de cadastros</h1>
        <p className={s.sub}>Documentos e informações das solicitações, com o prazo de guarda de cada uma. Só o setor de cadastro e os administradores acessam.</p>
      </div>

      <div className={s.kpis}>
        {kpis.map((x) => (
          <div key={x.rot} className={s.kpi} data-tom={x.atencao ? 'amarelo' : undefined}>
            <div className={s.kpiRotulo}>{x.rot}</div>
            <div className={s.kpiValor} data-tom={x.atencao ? 'amarelo' : undefined}>
              {x.val}
            </div>
            <div className={s.kpiContexto}>{x.ctx}</div>
          </div>
        ))}
      </div>

      <div className={s.filtros} role="group" aria-label="Filtrar por situação">
        {SITUACOES.map((f) => (
          <button key={f.id} type="button" className={s.filtro} aria-pressed={situacao === f.id} onClick={() => setSituacao(f.id)}>
            {f.rotulo} <b>{linhas.filter(f.f).length}</b>
          </button>
        ))}
        <button type="button" className={s.filtro} aria-pressed={atalho === 'compilar'} onClick={() => setAtalho((a) => (a === 'compilar' ? '' : 'compilar'))}>
          Compilam em 15 dias <b>{qtdCompilar}</b>
        </button>
        <button type="button" className={s.filtro} aria-pressed={atalho === 'compiladas'} onClick={() => setAtalho((a) => (a === 'compiladas' ? '' : 'compiladas'))}>
          Compiladas <b>{qtdCompiladas}</b>
        </button>
      </div>

      <div className={s.linhaFiltros}>
        <label style={{ position: 'relative', display: 'block', flex: '1 1 320px', maxWidth: 420 }}>
          <input type="search" className={s.busca} placeholder="Cliente, CNPJ/CPF, código no SIG, vendedor ou número" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" style={{ paddingRight: 32 }} />
          <Search size={16} style={{ position: 'absolute', right: 10, top: 9, color: 'var(--texto-sec)' }} />
        </label>
        <label className={s.campoLinha}>
          Concluída de
          <input type="date" value={de} onChange={(e) => setDe(e.target.value)} />
        </label>
        <label className={s.campoLinha}>
          até
          <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
        </label>
      </div>

      {visiveis.length === 0 ? (
        <div className={`${s.vazio} ${s.bloco}`}>{linhas.length === 0 ? 'Ainda não há solicitações.' : 'Nenhuma solicitação neste filtro.'}</div>
      ) : (
        <div className={s.rolagem}>
          <table className={`${s.tabela} ${s.listaTabela}`}>
            <thead>
              <tr>
                <th>Número</th>
                <th>Cliente</th>
                <th>CNPJ / CPF</th>
                <th>Etapa</th>
                <th>Concluída</th>
                <th>Código SIG</th>
                <th className={s.num}>Documentos</th>
                <th>Guarda</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((x) => {
                return (
                  <tr key={x.id} className={s.clicavel} onClick={() => router.push(`/clientes/${x.id}`)}>
                    <td className={s.mono}>{codigo(x.numero)}</td>
                    <td>
                      <Link href={`/clientes/${x.id}`} className={s.razao} onClick={(e) => e.stopPropagation()}>
                        {x.razao}
                      </Link>
                      <div className={s.fraco}>{[x.fantasia, cidadeUf(x), x.vendedor].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td className={s.mono} data-rotulo={x.tipo === 'PF' ? 'CPF' : 'CNPJ'}>
                      {fmtDoc(x.doc)}
                    </td>
                    <td>
                      <span className={s.etapa} data-etapa={x.etapa}>
                        {NOME_ETAPA[x.etapa]}
                      </span>
                    </td>
                    <td data-rotulo="Concluída">{x.concluidaEm ? dataCurta(x.concluidaEm) : <span className={s.fraco}>Em andamento</span>}</td>
                    <td className={s.mono} data-rotulo="Código SIG">
                      {x.codigoSig || <span className={s.fraco}>-</span>}
                    </td>
                    <td className={s.num} data-rotulo="Documentos">
                      {x.compiladaEm ? (
                        <span className={s.fraco}>Resumo</span>
                      ) : (
                        <>
                          {x.qtdArquivos}
                          {x.qtdArquivos > 0 && <div className={s.fraco}>{mb(x.bytes)}</div>}
                        </>
                      )}
                    </td>
                    <td data-rotulo="Guarda">
                      {x.substituidaPor !== null ? (
                        <span className={s.alerta}>Substituída por {codigo(x.substituidaPor)}: sai na próxima noite</span>
                      ) : x.compiladaEm ? (
                        <span className={s.fraco}>Compilada em {dataCurta(x.compiladaEm)}</span>
                      ) : x.compilarEm ? (
                        <span className={aCompilar(x) ? s.alerta : undefined}>Compila em {dataCurta(x.compilarEm)}</span>
                      ) : (
                        <span className={s.fraco}>Sem prazo (em andamento)</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className={s.colunas}>
        <section className={s.bloco}>
          <h2 className={s.blocoTitulo}>Regra de guarda</h2>
          <ul className={s.regra}>
            {REGRA_GUARDA.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </section>
        <section className={s.bloco}>
          <h2 className={s.blocoTitulo}>Últimas compilações</h2>
          {descartes.length === 0 ? (
            <p className={s.sub}>Nada compilado ainda.</p>
          ) : (
            <table className={s.tabela}>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>O que houve</th>
                  <th className={s.num}>Documentos</th>
                </tr>
              </thead>
              <tbody>
                {descartes.map((d, i) => (
                  <tr key={`${d.em}-${i}`}>
                    <td>{dataCurta(d.em)}</td>
                    <td>
                      {d.oQue === 'orfaos'
                        ? 'Envios interrompidos (arquivos sem registro)'
                        : `${d.numero ? codigo(d.numero) : ''} ${d.oQue === 'compilada' ? 'compilada em resumo' : 'apagada (substituída por uma mais nova)'}${d.etapa ? ` (${NOME_ETAPA[d.etapa]})` : ''}`}
                    </td>
                    <td className={s.num}>
                      {d.qtdArquivos || '-'}
                      {d.bytes > 0 && <div className={s.fraco}>{mb(d.bytes)}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
