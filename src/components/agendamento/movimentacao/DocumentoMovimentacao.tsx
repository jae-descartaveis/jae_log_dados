'use client';

import type { LinhaMovimentacao, TotaisMovimentacao } from '@/lib/agendamento/movimentacao';
import { fmtData } from '@/lib/agendamento/regras';
import s from './movimentacao.module.css';

/** Linhas por folha: cabeçalho, linhas, total geral e assinatura cabem numa A4 em paisagem. */
const LINHAS_POR_FOLHA = 26;

const moeda = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dataHora = (iso: string) => {
  const d = new Date(iso);
  const z = { timeZone: 'America/Sao_Paulo' } as const;
  return `${d.toLocaleDateString('pt-BR', z)} ${d.toLocaleTimeString('pt-BR', { ...z, hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
};

/** Colunas no padrão do relatório do SIG (cabeçalhos em duas linhas, valores alinhados à direita). */
const COLUNAS: { rotulo: React.ReactNode; largura: string; campo?: keyof TotaisMovimentacao }[] = [
  { rotulo: 'Valor Total dos Produtos', largura: '7%', campo: 'produtos' },
  { rotulo: 'Valor ICMS', largura: '6%', campo: 'icms' },
  { rotulo: 'Valor ICMS Não Apro.', largura: '5.5%', campo: 'icmsNaoApro' },
  { rotulo: 'Valor ICMS Substituição', largura: '6.5%', campo: 'icmsSt' },
  { rotulo: 'Valor IPI', largura: '5%', campo: 'ipi' },
  { rotulo: 'Valor IPI Não Apro.', largura: '5.5%', campo: 'ipiNaoApro' },
  { rotulo: 'Valor Frete', largura: '5%', campo: 'frete' },
  { rotulo: 'Outras Despesas', largura: '5.5%', campo: 'outras' },
  { rotulo: 'Descontos', largura: '5.5%', campo: 'descontos' },
  { rotulo: 'Valor Total', largura: '7%', campo: 'total' },
];

/**
 * Folhas do Relatório de Movimentação de Compras (03/12/2026), no padrão do relatório do SIG. Várias folhas
 * quando passa de LINHAS_POR_FOLHA; o total geral e o campo de assinatura (`assinatura`) ficam na última.
 */
export function DocumentoMovimentacao({
  linhas,
  totais,
  de,
  ate,
  usuarioNome,
  geradoEm,
  assinatura,
}: {
  linhas: LinhaMovimentacao[];
  totais: TotaisMovimentacao;
  de: string;
  ate: string;
  usuarioNome: string;
  geradoEm: string;
  assinatura: React.ReactNode;
}) {
  const folhas: LinhaMovimentacao[][] = [];
  for (let i = 0; i < linhas.length; i += LINHAS_POR_FOLHA) folhas.push(linhas.slice(i, i + LINHAS_POR_FOLHA));
  if (!folhas.length) folhas.push([]);
  const periodo = `${fmtData(de)} a ${fmtData(ate)}`;

  return (
    <div className={s.folhas}>
      {folhas.map((folha, f) => (
        <section key={f} className={s.folha} aria-label={`Página ${f + 1} de ${folhas.length}`}>
          <div className={s.topoFolha}>
            <div>
              <div className={s.empresa}>JAE ILHA DESCARTAVEIS E LIMPEZA LTDA</div>
              <div className={s.usuarioLinha}>Usuário {usuarioNome.toUpperCase()} - Módulo AGENDAMENTO - Menu RELATÓRIO DE MOVIMENTAÇÃO</div>
              <div className={s.tituloRel}>Relatório de Movimentação de Compras de {periodo}</div>
              <div className={s.filtro}>Filtro(s) Utilizado(s): Período de Recebimento = {periodo}</div>
            </div>
            <div className={s.pagina}>
              Página: {f + 1} / {folhas.length}
              <br />
              {dataHora(geradoEm)}
            </div>
          </div>

          <table className={s.doc}>
            <colgroup>
              <col style={{ width: '6.5%' }} />
              <col style={{ width: '6%' }} />
              <col />
              <col style={{ width: '2.5%' }} />
              <col style={{ width: '3%' }} />
              {COLUNAS.map((c, i) => (
                <col key={i} style={{ width: c.largura }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th className={s.esq}>Documento</th>
                <th className={s.esq}>Emissão</th>
                <th className={s.esq} style={{ textAlign: 'center' }}>
                  Fornecedor
                </th>
                <th className={s.centro}>UF</th>
                <th className={s.centro}>Vend.</th>
                {COLUNAS.map((c, i) => (
                  <th key={i}>{c.rotulo}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {folha.map((l) => (
                <tr key={l.chave}>
                  <td className={s.esq}>{l.documento}</td>
                  <td className={s.esq}>{fmtData(l.emissao)}</td>
                  <td className={s.esq} title={l.fornecedor}>
                    {l.fornecedor}
                  </td>
                  <td className={s.centro}>{l.uf}</td>
                  <td className={s.centro}>0</td>
                  {COLUNAS.map((c, i) => (
                    <td key={i}>{moeda(l[c.campo!])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
            {f === folhas.length - 1 && (
              <tfoot>
                <tr>
                  <td colSpan={5} style={{ textAlign: 'right' }}>
                    TOTAL GERAL:
                  </td>
                  {COLUNAS.map((c, i) => (
                    <td key={i}>{moeda(totais[c.campo!])}</td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>

          {f === folhas.length - 1 && <div className={s.rodapeFolha}>{assinatura}</div>}
        </section>
      ))}
    </div>
  );
}
