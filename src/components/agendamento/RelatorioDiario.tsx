'use client';

import { ChevronLeft, ChevronRight, Printer } from '@carbon/icons-react';
import Link from 'next/link';
import p from '@/components/comum/painel.module.css';
import { diaSemana, fmtData, fmtNum, resumir, somarDias } from '@/lib/agendamento/regras';
import { useDadosAgendamento } from './DadosAgendamento';
import s from './relatorio.module.css';

/**
 * AGENDAMENTO DIÁRIO: conteúdo do relatório do sistema atual (fabricante, NF, produto, OC,
 * peso, volumes e totais), sem o valor e com o portão (pedido de 25/11/2026), no padrão do DESIGN.md. Imprime pelo navegador (Ctrl+P ou botão).
 */
export function RelatorioDiario({ data }: { data: string }) {
  const { lista: agendamentos } = useDadosAgendamento();
  const linhas = agendamentos
    .filter((a) => a.dataAgenda === data && a.estado !== 'cancelado')
    .sort((x, y) => x.fornecedor.localeCompare(y.fornecedor, 'pt-BR'));
  const r = resumir(linhas);

  return (
    <main className={s.pagina}>
      <div className={s.barra}>
        <div className={s.navData}>
          <Link href={`/agendamento/relatorio?data=${somarDias(data, -1)}`} className={p.botao} aria-label="Dia anterior">
            <ChevronLeft size={16} />
          </Link>
          <Link href={`/agendamento/relatorio?data=${somarDias(data, 1)}`} className={p.botao} aria-label="Próximo dia">
            <ChevronRight size={16} />
          </Link>
          <Link href="/agendamento" className={p.botao}>
            Voltar à agenda
          </Link>
        </div>
        <button className={p.botaoPrim} onClick={() => window.print()}>
          <Printer size={16} /> Imprimir
        </button>
      </div>

      <article className={s.folha}>
        <header className={s.cab}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marca/logo-provisoria.png" alt="JAE Descartáveis" className={s.logo} />
          <div className={s.tituloBloco}>
            <h1 className={s.titulo}>Agendamento diário</h1>
            <div className={s.data}>
              {fmtData(data)} <span>{diaSemana(data)}</span>
            </div>
          </div>
          <div className={s.carros}>
            <span className="rotulo">Carros agendados</span>
            <strong>{r.carros}</strong>
          </div>
        </header>

        <table className={s.tabela}>
          <thead>
            <tr>
              <th>Fabricante</th>
              <th>NF</th>
              <th>Tipo do produto</th>
              <th>Ordem de compra</th>
              <th data-num>Peso (kg)</th>
              <th data-num>Volumes</th>
              <th>Portão</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((a) => (
              <tr key={a.id}>
                <td>{a.fornecedor}</td>
                <td className="mono">{a.nfNumero ?? ''}</td>
                <td>{a.tipoProduto}</td>
                <td className="mono">{a.ordemCompra}</td>
                <td data-num>{fmtNum(a.pesoKg, 2)}</td>
                <td data-num>{fmtNum(a.quantidade)}</td>
                <td>{a.local}</td>
              </tr>
            ))}
            {linhas.length === 0 && (
              <tr>
                <td colSpan={7} className={s.vazio}>
                  Nenhum agendamento neste dia.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}>Total geral</td>
              <td data-num>{fmtNum(r.pesoKg, 2)}</td>
              <td data-num>{fmtNum(r.volumes)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
        <footer className={s.rodape}>
          Gerado em {new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · Sistemas de Logística JAE · dados de exemplo (protótipo)
        </footer>
      </article>
    </main>
  );
}
