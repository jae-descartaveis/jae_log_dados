'use client';

import { ChevronLeft, ChevronRight, Printer } from '@carbon/icons-react';
import Link from 'next/link';
import { useEffect } from 'react';
import p from '@/components/comum/painel.module.css';
import { diaSemana, fmtData, fmtNum, linhasDeNotas, resumir, somarDias } from '@/lib/agendamento/regras';
import { useDadosAgendamento } from './DadosAgendamento';
import s from './relatorio.module.css';

/**
 * AGENDAMENTO DIÁRIO: conteúdo do relatório do sistema atual (fabricante, NF, produto, OC,
 * peso, volumes e totais), UMA LINHA POR NOTA, sem o valor e com o portão (pedido de 25/11/2026), no padrão do DESIGN.md. Imprime pelo navegador (Ctrl+P ou botão).
 */
export function RelatorioDiario({ data }: { data: string }) {
  const { lista: agendamentos, garantir } = useDadosAgendamento();
  // Dia mais antigo que o período carregado: traz do banco (02/12/2026).
  useEffect(() => {
    garantir(data).catch(() => undefined);
  }, [data, garantir]);
  const doDia = agendamentos
    .filter((a) => a.dataAgenda === data && a.estado !== 'cancelado')
    .sort((x, y) => x.fornecedor.localeCompare(y.fornecedor, 'pt-BR') || x.senha.localeCompare(y.senha));
  // Uma linha por NOTA (um carro com 3 notas ocupa 3 linhas); a contagem do cabeçalho é de linhas.
  const linhas = linhasDeNotas(doDia);
  const r = resumir(doDia);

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
            <span className="rotulo">Notas agendadas</span>
            <strong>{r.notas}</strong>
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
            {linhas.map(({ a, nota, i }) => (
              <tr key={`${a.id}-${i}`}>
                <td>{a.fornecedor}</td>
                <td className="mono">{nota.nfNumero ?? ''}</td>
                <td>{nota.tipoProduto}</td>
                <td className="mono">{nota.ordemCompra}</td>
                <td data-num>{fmtNum(nota.pesoKg, 2)}</td>
                <td data-num>{fmtNum(nota.quantidade)}</td>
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
