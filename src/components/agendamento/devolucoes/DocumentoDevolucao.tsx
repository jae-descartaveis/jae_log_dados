'use client';

import { fmtQtd, textoDevolucao, type Devolucao, type NotaDevolucao } from '@/lib/agendamento/devolucoes';
import { fmtData } from '@/lib/agendamento/regras';
import m from '../movimentacao/movimentacao.module.css';
import d from './devolucoes.module.css';

const moeda = (n: number | null) => (n ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const unitario = (n: number | null) => (n === null ? '' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }));
const custo = (n: number | null | undefined) => (n === null || n === undefined ? '' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const COBRANCA: Record<string, string> = { BLT: 'BOLETO' };
const cnpj = (c: string | null) => (c && c.length === 14 ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : (c ?? ''));
const agora = () => {
  const z = { timeZone: 'America/Sao_Paulo' } as const;
  const t = new Date();
  return `${t.toLocaleDateString('pt-BR', z)} ${t.toLocaleTimeString('pt-BR', { ...z, hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
};

/**
 * PDF da devolução (04/12/2026) no padrão do "Relatório de Entrada de Mercadorias" do SIG: a parte digitada traz
 * os dados da NF-e (fornecedor, documento, itens e totais, do XML); o texto da devolução, que antes era escrito à
 * mão, vem digitado abaixo de Observações / Nota Consolidada.
 * Com o SIG2000 (04/12/2026): código do fornecedor, código reduzido e descrição do SIG, modo de cobrança e prazo. Estoque
 * e custos são os de hoje (a API não tem o histórico): "Estoque hoje" no lugar de Est. Inicial/Final e "Custo hoje"
 * no lugar de Custo Anterior. Sem o SIG (nota não lançada ou fora do ar), essas colunas ficam em branco.
 */
export function DocumentoDevolucao({ devolucao, nota }: { devolucao: Devolucao; nota: NotaDevolucao }) {
  const sig = nota.sig ?? null;
  const qtdTotal = nota.itens.reduce((t, i) => t + (i.quantidade ?? 0), 0);
  const subtotal = nota.valorProdutos ?? nota.itens.reduce((t, i) => t + (i.valor ?? 0), 0);
  const totais: [string, number | null][] = [
    ['Desconto da Nota Fiscal:', nota.desconto],
    ['Valor do Frete:', nota.frete],
    ['Outras Despesas Acessórias:', nota.outras],
    ['Valor do Icms:', nota.icms],
    ['Valor do ICMS Substituição:', nota.icmsSt],
    ['Valor do IPI:', nota.ipi],
  ];
  return (
    <div className={m.folhas}>
      <section className={`${m.folha} ${d.folha}`} aria-label="Relatório de Entrada de Mercadorias">
        <div className={m.topoFolha}>
          <div>
            <div className={m.empresa}>JAE ILHA DESCARTAVEIS E LIMPEZA LTDA</div>
            <div className={m.usuarioLinha}>Usuário : {devolucao.usuarioNome.toUpperCase()} - Módulo : AGENDAMENTO - Menu : DEVOLUÇÕES</div>
          </div>
          <div className={m.pagina}>
            Página : 1 / 1
            <br />
            {agora()}
          </div>
        </div>
        <div className={d.titulo}>Relatório de Entrada de Mercadorias</div>

        <div className={d.cabecalho}>
          <div className={d.cabEsq}>
            <div>
              Fornecedor : {sig?.fornecedorCod ?? cnpj(nota.emitenteCnpj)} - {(nota.emitenteNome ?? '').toUpperCase()}
            </div>
            <div>Nome Fantasia : {(nota.emitenteFantasia ?? '').toUpperCase()}</div>
          </div>
          <div className={d.cabMeio}>
            <div>
              Documento : {nota.numero}
              <span className={d.serie}>Série : {nota.serie ?? ''}</span>
            </div>
            <div>Tipo de Entrada : {nota.natureza ?? ''}</div>
          </div>
          <div className={d.cabDir}>
            <div>
              <span>Emissão :</span> {fmtData(nota.emissao)}
            </div>
            <div>
              <span>Devolução :</span> {fmtData(devolucao.data)}
            </div>
          </div>
        </div>

        <table className={d.itens}>
          <colgroup>
            <col style={{ width: '3.5%' }} />
            <col style={{ width: '7.5%' }} />
            <col />
            <col style={{ width: '3.5%' }} />
            <col style={{ width: '4.5%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '6.5%' }} />
            <col style={{ width: '6%' }} />
            <col style={{ width: '6%' }} />
            <col style={{ width: '6.5%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '8.5%' }} />
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={2}>Item</th>
              <th rowSpan={2} className={d.esq}>Código</th>
              <th rowSpan={2} className={d.centro}>Descrição do Produto</th>
              <th rowSpan={2} className={d.centro}>Un.</th>
              <th rowSpan={2} className={d.centro}>CFOP</th>
              <th rowSpan={2}>Estoque hoje</th>
              <th rowSpan={2}>Qtd.</th>
              <th colSpan={2} className={d.centro}>Custo hoje</th>
              <th rowSpan={2}>Unitário</th>
              <th rowSpan={2}>Total</th>
              <th rowSpan={2} className={d.centro}>Anotações</th>
            </tr>
            <tr>
              <th>Unitário</th>
              <th>Médio</th>
            </tr>
          </thead>
          <tbody>
            {nota.itens.map((i) => {
              const g = sig?.itens[i.nItem];
              return (
                <tr key={i.nItem} className={devolucao.itens.some((x) => x.nItem === i.nItem) ? d.devolvido : undefined}>
                  <td className={d.centro}>{i.nItem}</td>
                  <td className={d.esq}>{g?.codigo ?? i.codigo ?? ''}</td>
                  <td className={d.esq}>{g?.descricao ?? i.descricao ?? ''}</td>
                  <td className={d.centro}>{i.unidade ?? ''}</td>
                  <td className={d.centro}>{i.cfop ?? ''}</td>
                  <td>{g?.estoqueHoje === null || g?.estoqueHoje === undefined ? '' : `${fmtQtd(g.estoqueHoje)} ${g.unidadeEstoque ?? ''}`.trim()}</td>
                  <td>{fmtQtd(i.quantidade)}</td>
                  <td>{custo(g?.custoUnitario)}</td>
                  <td>{custo(g?.custoMedio)}</td>
                  <td>{unitario(i.valorUnitario)}</td>
                  <td>{moeda(i.valor)}</td>
                  <td className={d.anotacao} />
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className={d.rodape}>
          <div className={d.rodapeEsq}>
            <div className={d.linhaQtd}>
              <strong>Observações:</strong>
              <span>
                <strong>Qtd. Total:</strong> {fmtQtd(qtdTotal)}
              </span>
            </div>
            {/* As observações da NF-e (texto do fornecedor, às vezes enorme) não saem no PDF (04/12/2026). */}
            <div className={d.consolidada}>Nota Consolidada</div>
            <div className={d.devolucao}>
              {devolucao.itens.map((i) => (
                <p key={i.nItem}>
                  {textoDevolucao(i).map((t, n) => (
                    <span key={n}>{t}</span>
                  ))}
                </p>
              ))}
            </div>
            <div className={d.cobranca}>
              <div>
                <strong>Modo de Cobrança:</strong> {sig?.modoCobranca ? [sig.modoCobranca, COBRANCA[sig.modoCobranca]].filter(Boolean).join(' - ') : ''}
              </div>
              <div>
                <strong>Prazo de Pagto.:</strong> {sig?.prazoPagamento ?? ''}
              </div>
            </div>
            <div className={d.peso}>
              <strong>Total de Peso:</strong> Bruto: {nota.pesoBruto === null ? '' : nota.pesoBruto.toLocaleString('pt-BR', { minimumFractionDigits: 4 })}
              <span>
                <strong>Líquido:</strong> {nota.pesoLiquido === null ? '' : nota.pesoLiquido.toLocaleString('pt-BR', { minimumFractionDigits: 4 })}
              </span>
            </div>
          </div>
          <dl className={d.totais}>
            <div className={d.subtotal}>
              <dt>Sub-Total :</dt>
              <dd>{moeda(subtotal)}</dd>
            </div>
            {totais.map(([r, v]) => (
              <div key={r}>
                <dt>{r}</dt>
                <dd>{moeda(v)}</dd>
              </div>
            ))}
            <div className={d.totalNota}>
              <dt>Total da Nota :</dt>
              <dd>{moeda(nota.valor)}</dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  );
}
