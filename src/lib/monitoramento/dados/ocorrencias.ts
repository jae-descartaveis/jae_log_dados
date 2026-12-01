/**
 * Ocorrências do SAC (pedido de 01/12/2026), tipos e regras que valem no servidor e no navegador.
 * Ocorrência = problema numa NF que foi dada como entregue: entrega parcial, pedido em desacordo, inversão de
 * produto, vale comercial etc. Uma linha por PRODUTO; a mesma NF pode ter várias linhas.
 *
 * EFICIÊNCIA da rota = (realizadas − NFs com ocorrência) ÷ pedidos; a ocorrência chega à rota pelo romaneio
 * do Fusion em que a NF saiu (regra completa em docs/monitoramento/REGRAS_DE_NEGOCIO.md).
 * O indicador antigo (realizadas ÷ pedidos) se chama agora "Pontualidade & Entrega".
 */

export interface Ocorrencia {
  data: string;
  nf: string;
  n: number;
  clienteCodigo: string;
  cliente: string;
  motivo: string;
  produto: string;
  codigoProduto: string;
  quantidade: number | null;
  valorTotal: number | null;
  setor: string;
  conclusao: string;
  causador: string;
  placa: string;
  statusSac: string;
}

/** Como vem do banco: com o romaneio do Fusion em que a NF saiu (null = não achado). */
export type OcorrenciaDoPeriodo = Ocorrencia & { dataRomaneio: string | null; idCarga: string | null };

/** Régua base do sistema: nada antes de 22/09/2026 (início do histórico de operações e dos romaneios). */
export const INICIO_OCORRENCIAS = '2026-09-22';

/** Distância máxima (dias corridos) entre a data da ocorrência e a do romaneio para ligar pela NF. */
export const DIAS_LIGACAO_ROMANEIO = 10;

/** NF só com dígitos, sem zeros à esquerda (igual ao Fusion). */
export const nfChave = (v: unknown) => String(v ?? '').replace(/\D/g, '').replace(/^0+/, '');
