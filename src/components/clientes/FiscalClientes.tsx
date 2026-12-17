'use client';

import { ArrowLeft } from '@carbon/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { liberarCadastroCliente } from '@/app/(fiscal)/fiscal/clientes/acoes';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import { TIPOS_CONTRIBUINTE, contribuintePorIE } from '@/lib/clientes/opcoesSig';
import { NOME_MOTIVO, PESSOAS_SIG, cidadeUf, codigo, dataCurta, dataHora, enderecoTexto, fmtCep, fmtDoc, haQuanto, type Solicitacao } from '@/lib/clientes/tipos';
import s from './clientes.module.css';

/**
 * Cadastro de cliente no Fiscal (17/12/2026, migração 0078). Logo depois da solicitação da vendedora, o Fiscal responde
 * dois campos do SIG: Pessoa (Jurídica, Física, CEI, Jurídica não contribuinte) e Tipo de contribuinte (aba Ficha
 * Financeira). "Liberar" manda a solicitação para o setor de cadastro. O CST o SIG preenche sozinho pelo tipo de
 * contribuinte.
 */
export function FiscalClientes({ lista, podeLiberar }: { lista: Solicitacao[]; podeLiberar: boolean }) {
  const pendentes = lista.filter((x) => x.etapa === 'fiscal');
  const liberadas = lista.filter((x) => x.etapa !== 'fiscal');
  return (
    <div className={s.pagina}>
      <div>
        <h1 className={s.titulo}>Cadastro de cliente</h1>
        <p className={s.sub}>
          Responda a Pessoa e o Tipo de contribuinte de cada ficha e clique em Liberar. A solicitação segue para o setor de cadastro.
          {podeLiberar ? '' : ' Seu perfil no Fiscal só consulta.'}
        </p>
      </div>
      <Tabela titulo={`Aguardando o Fiscal (${pendentes.length})`} lista={pendentes} vazio="Nenhuma ficha esperando." />
      <Tabela titulo="Liberadas nos últimos 60 dias" lista={liberadas} vazio="Nenhuma liberada ainda." liberadas />
    </div>
  );
}

function Tabela({ titulo, lista, vazio, liberadas }: { titulo: string; lista: Solicitacao[]; vazio: string; liberadas?: boolean }) {
  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>{titulo}</h2>
      {lista.length ? (
        <div className={s.rolagem}>
          <table className={s.tabela}>
            <thead>
              <tr>
                <th>Código</th>
                <th>Cliente</th>
                <th>CNPJ/CPF</th>
                <th>Inscrição estadual</th>
                <th>Vendedor</th>
                <th>{liberadas ? 'Respostas' : 'Aberta'}</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((x) => (
                <tr key={x.id}>
                  <td className="mono">
                    <Link href={`/fiscal/clientes/${x.id}`}>{codigo(x.numero)}</Link>
                  </td>
                  <td className={s.razao}>
                    <Link href={`/fiscal/clientes/${x.id}`}>{x.razao}</Link>
                    <div className={s.fraco}>{cidadeUf(x)}</div>
                  </td>
                  <td className="mono">{fmtDoc(x.doc)}</td>
                  <td className="mono">{x.inscricaoEstadual || '-'}</td>
                  <td>{x.vendedor}</td>
                  <td>{liberadas ? `${x.fiscalPessoa} · ${x.fiscalContribuinte}${x.fiscalPor ? ` · ${x.fiscalPor}` : ''}` : haQuanto(x.criadaEm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={s.sub}>{vazio}</p>
      )}
    </section>
  );
}

export function FichaFiscal({ sol, podeLiberar }: { sol: Solicitacao; podeLiberar: boolean }) {
  const router = useRouter();
  const sugestao = contribuintePorIE(sol.inscricaoEstadual);
  const [pessoa, setPessoa] = useState(sol.fiscalPessoa || (sol.tipo === 'PF' ? 'Física' : 'Jurídica'));
  const [contrib, setContrib] = useState(sol.fiscalContribuinte || sugestao.tipo);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const pendente = sol.etapa === 'fiscal';

  async function liberar() {
    setErro('');
    setOcupado(true);
    try {
      const r = await chamarAcao(() => liberarCadastroCliente(sol.id, pessoa, contrib));
      if (!r.ok) return setErro(r.erro);
      router.push('/fiscal/clientes');
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro inesperado.');
    } finally {
      setOcupado(false);
    }
  }

  const dados: [string, string][] = [
    ['Tipo de cliente', sol.tipo === 'PF' ? 'Pessoa física' : 'Empresa'],
    [sol.tipo === 'PF' ? 'CPF' : 'CNPJ', fmtDoc(sol.doc)],
    ['Razão social', sol.razao],
    ['Nome fantasia', sol.fantasia],
    ['Inscrição estadual', sol.inscricaoEstadual],
    ['Inscrição municipal', sol.inscricaoMunicipal],
    ['Atividade (Receita)', sol.cnae],
    ['Situação na Receita', sol.situacaoReceita],
    ['Ramo informado', sol.ramo],
    [sol.tipo === 'PF' ? 'Nascimento' : 'Fundação', dataCurta(sol.fundacao)],
    ['Endereço', [[sol.logradouro, sol.enderecoNumero].filter(Boolean).join(', '), sol.complemento, sol.bairro, cidadeUf(sol), fmtCep(sol.cep)].filter(Boolean).join(' · ')],
    ['Endereço de entrega', sol.entrega ? enderecoTexto(sol.entrega) : ''],
    ['Motivo', sol.motivo === 'novo' ? '' : `${NOME_MOTIVO[sol.motivo]} do código ${sol.codigoSigAnterior} do SIG`],
    ['Vendedor', sol.vendedor],
    ['Aberta em', dataHora(sol.criadaEm)],
  ];

  return (
    <div className={`${s.pagina} ${s.estreita}`}>
      <Link href="/fiscal/clientes" className={s.voltar}>
        <ArrowLeft size={16} /> Voltar para a lista
      </Link>
      <section className={s.bloco}>
        <div className={s.codigo}>{codigo(sol.numero)}</div>
        <h1 className={s.nomeCliente}>{sol.razao}</h1>
        <dl className={s.dados} style={{ marginTop: 12 }}>
          {dados
            .filter(([, v]) => v)
            .map(([r, v]) => (
              <div key={r}>
                <dt>{r}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>
      </section>
      <section className={s.bloco}>
        <h2 className={s.blocoTitulo}>Campos do SIG</h2>
        {pendente ? (
          <div className={s.form}>
            <div className={s.grade2}>
              <label className={s.campo}>
                Pessoa
                <select value={pessoa} onChange={(e) => setPessoa(e.target.value)} disabled={!podeLiberar}>
                  {PESSOAS_SIG.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
              <label className={s.campo}>
                <span>
                  Tipo de contribuinte <span className={s.opc}>(aba Ficha Financeira)</span>
                </span>
                <select value={contrib} onChange={(e) => setContrib(e.target.value)} disabled={!podeLiberar}>
                  {TIPOS_CONTRIBUINTE.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className={s.sub}>Sugestão pela inscrição estadual: {sugestao.tipo}. O CST o SIG preenche sozinho pelo tipo de contribuinte.</p>
            {erro && <div className={s.erro}>{erro}</div>}
            {podeLiberar && (
              <div className={s.acoes}>
                <button type="button" className={s.botaoPrim} disabled={ocupado} onClick={liberar}>
                  {ocupado ? 'Liberando...' : 'Liberar'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className={s.sub}>
            Liberada{sol.fiscalEm ? ` em ${dataHora(sol.fiscalEm)}` : ''}
            {sol.fiscalPor ? ` por ${sol.fiscalPor}` : ''}: Pessoa {sol.fiscalPessoa}, Tipo de contribuinte {sol.fiscalContribuinte}.
          </p>
        )}
      </section>
    </div>
  );
}
