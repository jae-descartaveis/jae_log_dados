'use client';

import { useState } from 'react';
import { diaSP, diasDoMes, mesesComMovimento, rankingVendedoras, resumoCredito, type ResumoCredito } from '@/lib/clientes/painel';
import { moeda, type Solicitacao } from '@/lib/clientes/tipos';
import s from './clientes.module.css';

const NOME_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (m: string) => `${NOME_MES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`;
const diaCurto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

const LINHAS: { rot: string; val: (r: ResumoCredito) => string; ctx: string }[] = [
  { rot: 'Solicitações recebidas', val: (r) => String(r.recebidas), ctx: 'Abertas pelas vendedoras' },
  { rot: 'Clientes aprovados', val: (r) => String(r.aprovados), ctx: 'Com limite liberado' },
  { rot: 'Clientes criados no SIG', val: (r) => String(r.criadosSig), ctx: 'Marcados como cadastrados no SIG' },
  { rot: 'Crédito liberado', val: (r) => moeda(r.credito), ctx: 'Soma dos limites aprovados' },
  { rot: 'Crédito médio por cliente', val: (r) => (r.creditoMedio === null ? '-' : moeda(r.creditoMedio)), ctx: 'Crédito liberado ÷ clientes aprovados' },
];

/** Cadastro e liberação de crédito por dia e por mês, e as vendedoras que mais mandaram clientes no mês. */
export function PainelCredito({ lista, agora }: { lista: Solicitacao[]; agora: number }) {
  const hoje = diaSP(new Date(agora).toISOString());
  const meses = mesesComMovimento(lista, agora);
  const [mes, setMes] = useState(meses[0]);
  const rHoje = resumoCredito(lista, hoje);
  const rMes = resumoCredito(lista, mes);
  const dias = diasDoMes(lista, mes, agora);
  const ranking = rankingVendedoras(lista, mes);

  return (
    <>
      <section className={s.bloco}>
        <h2 className={s.blocoTitulo}>
          <span>Cadastro e crédito</span>
          <select className={s.selectMini} value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mês">
            {meses.map((m) => (
              <option key={m} value={m}>
                {nomeMes(m)}
              </option>
            ))}
          </select>
        </h2>
        <div className={s.rolagem}>
          <table className={s.tabela}>
            <thead>
              <tr>
                <th>Indicador</th>
                <th className={s.num}>Hoje ({diaCurto(hoje)})</th>
                <th className={s.num}>No mês ({nomeMes(mes)})</th>
              </tr>
            </thead>
            <tbody>
              {LINHAS.map((l) => (
                <tr key={l.rot}>
                  <td>
                    {l.rot}
                    <div className={s.fraco}>{l.ctx}</div>
                  </td>
                  <td className={s.num}>{l.val(rHoje)}</td>
                  <td className={s.num}>{l.val(rMes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={s.bloco}>
        <h2 className={s.blocoTitulo}>Dia a dia em {nomeMes(mes)}</h2>
        {dias.length === 0 ? (
          <div className={s.vazio}>Nenhum movimento neste mês.</div>
        ) : (
          <div className={s.rolagem}>
            <table className={s.tabela}>
              <thead>
                <tr>
                  <th>Dia</th>
                  <th className={s.num}>Recebidas</th>
                  <th className={s.num}>Aprovados</th>
                  <th className={s.num}>Recusados</th>
                  <th className={s.num}>Criados no SIG</th>
                  <th className={s.num}>Crédito liberado</th>
                  <th className={s.num}>Crédito médio</th>
                </tr>
              </thead>
              <tbody>
                {dias.map((d) => (
                  <tr key={d.dia}>
                    <td className="mono">{diaCurto(d.dia)}</td>
                    <td className={s.num}>{d.recebidas}</td>
                    <td className={s.num}>{d.aprovados}</td>
                    <td className={s.num}>{d.recusados}</td>
                    <td className={s.num}>{d.criadosSig}</td>
                    <td className={s.num}>{moeda(d.credito)}</td>
                    <td className={s.num}>{d.creditoMedio === null ? '-' : moeda(d.creditoMedio)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={s.bloco}>
        <h2 className={s.blocoTitulo}>Vendedoras que mais mandaram clientes em {nomeMes(mes)}</h2>
        {ranking.length === 0 ? (
          <div className={s.vazio}>Nenhuma solicitação neste mês.</div>
        ) : (
          <div className={s.rolagem}>
            <table className={s.tabela}>
              <thead>
                <tr>
                  <th className={s.num}>#</th>
                  <th>Vendedora</th>
                  <th className={s.num}>Clientes enviados</th>
                  <th className={s.num}>Aprovados</th>
                  <th className={s.num}>Crédito liberado</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map((l, i) => (
                  <tr key={l.vendedor}>
                    <td className={s.num}>{i + 1}</td>
                    <td>{l.vendedor}</td>
                    <td className={s.num}>{l.enviadas}</td>
                    <td className={s.num}>{l.aprovados}</td>
                    <td className={s.num}>{moeda(l.credito)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
