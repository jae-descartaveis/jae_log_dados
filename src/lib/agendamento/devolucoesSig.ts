import 'server-only';
import { ALMOXARIFADO_SIG, emLotes, sessaoSig, sigConfigurado, type LinhaSig } from '@/lib/comum/sig2000';
import type { SigItem, SigNota } from './devolucoes';

/**
 * Completa o PDF da devolução com o SIG2000 (04/12/2026): código do fornecedor, modo de cobrança e prazo (da nota de
 * entrada, achada pela chave da NF-e) e, por item, código reduzido, descrição, estoque e custos de hoje.
 * null quando o SIG não está configurado ou a nota ainda não foi lançada lá.
 */

const num = (v: unknown) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const txt = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());

export async function sigDaNota(chave: string): Promise<SigNota | null> {
  if (!sigConfigurado() || !/^\d{44}$/.test(chave)) return null;
  const sig = await sessaoSig();
  const [nota] = await sig.consultar('produtos_notas_entrada', { chaveNfs: chave });
  if (!nota?.NFE_NUM) return null;
  const itensNota = (await sig.consultar('produtos_notas_entrada_itens', { nfeNum: String(nota.NFE_NUM), qtde: '500' })).filter((i) => num(i.NFE_ITEM) !== null);

  const porItem = await emLotes(itensNota, 6, async (i): Promise<[number, SigItem]> => {
    const reduzi = txt(i.PRO_REDUZI);
    let estoque: LinhaSig | undefined;
    let produto: LinhaSig | undefined;
    if (reduzi) {
      [[estoque], [produto]] = await Promise.all([
        sig.consultar('produtos_estoques', { reduzi, almoxarifado: ALMOXARIFADO_SIG }),
        sig.consultar('produtos_consultar', { reduzi }),
      ]);
    }
    return [
      Number(i.NFE_ITEM),
      {
        codigo: reduzi,
        descricao: txt(i.PRO_DESC),
        estoqueHoje: num(estoque?.SALDO_FISICO),
        unidadeEstoque: txt(estoque?.UNIDVENDA),
        custoUnitario: num(produto?.CUSTO_UNITARIO),
        custoMedio: num(produto?.MEDIO_UNITARIO),
      },
    ];
  });

  return {
    fornecedorCod: num(nota.FOR_COD),
    modoCobranca: txt(nota.MODO_COBR),
    prazoPagamento: txt(nota.PRAZO_PAG),
    itens: Object.fromEntries(porItem),
  };
}
