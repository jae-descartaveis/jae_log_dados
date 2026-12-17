'use client';

import { Add, Search } from '@carbon/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ABERTAS, NOME_ETAPA, cidadeUf, codigo, fmtDoc, haQuanto, moeda, parada, type Etapa, type Perfil, type Solicitacao } from '@/lib/clientes/tipos';
import s from './clientes.module.css';

type Filtro = 'abertas' | Etapa | 'todas';

/**
 * Solicitações (tela inicial do módulo): filtro por etapa com contagem, busca por cliente/CNPJ/vendedor/número
 * e selo de "parada" (em aberto sem movimentação há N dias, N nos Parâmetros). O vendedor só recebe as dele (RLS).
 */
export function ListaSolicitacoes({
  lista,
  perfil,
  diasAlerta,
  agora,
  filtroInicial,
  mensagem,
}: {
  lista: Solicitacao[];
  perfil: Perfil;
  diasAlerta: number;
  agora: number;
  filtroInicial: string;
  mensagem: string;
}) {
  const router = useRouter();
  const vend = perfil === 'vendedor';
  const FILTROS: { id: Filtro; rotulo: string; f: (x: Solicitacao) => boolean }[] = [
    { id: 'abertas', rotulo: 'Em aberto', f: (x) => ABERTAS.includes(x.etapa) },
    { id: 'fiscal', rotulo: 'No Fiscal', f: (x) => x.etapa === 'fiscal' },
    { id: 'recebida', rotulo: 'Recebidas', f: (x) => x.etapa === 'recebida' },
    { id: 'em_analise', rotulo: 'Em análise', f: (x) => x.etapa === 'em_analise' },
    { id: 'aguardando_documentos', rotulo: 'Retornadas', f: (x) => x.etapa === 'aguardando_documentos' },
    { id: 'aprovada', rotulo: vend ? 'Aprovadas' : 'Aprovadas, a lançar no SIG', f: (x) => x.etapa === 'aprovada' },
    { id: 'cadastrada_sig', rotulo: 'Cadastradas no SIG', f: (x) => x.etapa === 'cadastrada_sig' },
    { id: 'recusada', rotulo: 'Recusadas', f: (x) => x.etapa === 'recusada' },
    { id: 'todas', rotulo: 'Todas', f: () => true },
  ];
  const [filtro, setFiltro] = useState<Filtro>(() =>
    FILTROS.some((f) => f.id === filtroInicial) ? (filtroInicial as Filtro) : vend ? 'todas' : 'abertas',
  );
  const [busca, setBusca] = useState('');

  const escolher = (f: Filtro) => {
    setFiltro(f);
    // Guarda o filtro no endereço: voltar do detalhe abre no mesmo filtro.
    window.history.replaceState(null, '', `/clientes?filtro=${f}`);
  };

  const visiveis = useMemo(() => {
    const atual = FILTROS.find((f) => f.id === filtro) ?? FILTROS[0];
    const termo = busca.trim().toLowerCase();
    const termoDoc = termo.replace(/[.\-/\s]/g, '');
    return lista.filter(atual.f).filter((x) => {
      if (!termo) return true;
      return (
        [x.razao, x.fantasia, x.vendedor, codigo(x.numero), x.cidade, x.responsavel].join(' ').toLowerCase().includes(termo) ||
        (termoDoc.length > 0 && x.doc.toLowerCase().includes(termoDoc))
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista, filtro, busca]);

  return (
    <div className={s.pagina}>
      <div className={s.cabecalho}>
        <div>
          <h1 className={s.titulo}>Solicitações de cadastro</h1>
          <p className={s.sub}>
            {vend ? 'Suas solicitações de cadastro de cliente e a situação de cada uma.' : `Parada = em aberto sem movimentação há ${diasAlerta} dia${diasAlerta === 1 ? '' : 's'} ou mais.`}
          </p>
        </div>
        {perfil !== 'consulta' && (
          <Link href="/clientes/nova" className={s.botaoPrim}>
            <Add size={16} /> Nova solicitação
          </Link>
        )}
      </div>
      {mensagem && <div className={s.ok}>{mensagem}</div>}

      <div>
        <div className={s.filtros} role="group" aria-label="Filtrar por etapa">
          {FILTROS.map((f) => (
            <button key={f.id} type="button" className={s.filtro} aria-pressed={filtro === f.id} onClick={() => escolher(f.id)}>
              {f.rotulo} <b>{lista.filter(f.f).length}</b>
            </button>
          ))}
        </div>
      </div>

      <label style={{ position: 'relative', display: 'block', maxWidth: 420 }}>
        <input type="search" className={s.busca} placeholder="Buscar por cliente, CNPJ/CPF, vendedor ou número" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" style={{ paddingRight: 32 }} />
        <Search size={16} style={{ position: 'absolute', right: 10, top: 9, color: 'var(--texto-sec)' }} />
      </label>

      {visiveis.length === 0 ? (
        <div className={`${s.vazio} ${s.bloco}`}>
          {lista.length === 0
            ? perfil === 'consulta'
              ? 'Ainda não há solicitações.'
              : 'Ainda não há solicitações. Use "Nova solicitação" para abrir a primeira.'
            : 'Nenhuma solicitação neste filtro.'}
        </div>
      ) : (
        <div className={s.rolagem}>
          <table className={`${s.tabela} ${s.listaTabela}`}>
            <thead>
              <tr>
                <th>Número</th>
                <th>Cliente</th>
                <th>CNPJ / CPF</th>
                {!vend && <th>Vendedor</th>}
                {!vend && <th>Responsável</th>}
                <th className={s.num}>Limite</th>
                <th>Etapa</th>
                <th>Movimentação</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((x) => {
                const parou = parada(x, diasAlerta, agora);
                return (
                  <tr key={x.id} className={s.clicavel} onClick={() => router.push(`/clientes/${x.id}`)}>
                    <td className={s.mono}>{codigo(x.numero)}</td>
                    <td>
                      <Link href={`/clientes/${x.id}`} className={s.razao} onClick={(e) => e.stopPropagation()}>
                        {x.razao}
                      </Link>
                      <div className={s.fraco}>{[x.fantasia, cidadeUf(x)].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td className={s.mono} data-rotulo={x.tipo === 'PF' ? 'CPF' : 'CNPJ'}>
                      {fmtDoc(x.doc)}
                    </td>
                    {!vend && <td data-rotulo="Vendedor">{x.vendedor}</td>}
                    {!vend && <td data-rotulo="Responsável">{x.responsavel || <span className={s.fraco}>Sem responsável</span>}</td>}
                    <td className={s.num} data-rotulo={x.limiteAprovado !== null ? 'Limite aprovado' : 'Limite pedido'} title={x.limiteAprovado !== null ? 'Limite aprovado' : 'Limite solicitado'}>
                      {x.limiteAprovado !== null ? moeda(x.limiteAprovado) : <span className={s.fraco}>{moeda(x.limiteSolicitado)}</span>}
                    </td>
                    <td>
                      <span className={s.etapa} data-etapa={x.etapa}>
                        {NOME_ETAPA[x.etapa]}
                      </span>
                    </td>
                    <td className={parou ? s.alerta : s.fraco}>{parou ? `PARADA ${haQuanto(x.atualizadaEm, agora)}` : haQuanto(x.atualizadaEm, agora)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
