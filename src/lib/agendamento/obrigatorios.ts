/**
 * Campos do Novo agendamento que podem ser marcados como obrigatórios nos Parâmetros (14/12/2026, migração 0066).
 * O que não está marcado é opcional. A data agendada é sempre obrigatória e não aparece aqui.
 */
export type CampoObrigatorio =
  | 'fornecedor'
  | 'comprador'
  | 'dataContato'
  | 'local'
  | 'previsaoMin'
  | 'tipoVeiculo'
  | 'tipoCarga'
  | 'ordemCompra'
  | 'nfNumero'
  | 'tipoProduto'
  | 'quantidade'
  | 'pesoKg'
  | 'tempo'
  | 'xml'
  | 'solicitante';

export const CAMPOS_FORMULARIO: { grupo: string; campos: { id: CampoObrigatorio; rotulo: string; dica?: string }[] }[] = [
  {
    grupo: 'Fornecedor',
    campos: [
      { id: 'fornecedor', rotulo: 'Fornecedor' },
      { id: 'comprador', rotulo: 'Comprador' },
    ],
  },
  {
    grupo: 'Entrega',
    campos: [
      { id: 'dataContato', rotulo: 'Data do contato', dica: 'já vem com o dia de hoje' },
      { id: 'local', rotulo: 'Portão / local de recebimento' },
      { id: 'previsaoMin', rotulo: 'Previsão de descarga' },
      { id: 'tipoVeiculo', rotulo: 'Tipo de veículo' },
      { id: 'tipoCarga', rotulo: 'Tipo de carga' },
    ],
  },
  {
    grupo: 'Cada nota fiscal',
    campos: [
      { id: 'ordemCompra', rotulo: 'OC (ordem de compra)' },
      { id: 'nfNumero', rotulo: 'NF' },
      { id: 'tipoProduto', rotulo: 'Produto' },
      { id: 'quantidade', rotulo: 'Volumes' },
      { id: 'pesoKg', rotulo: 'Peso (kg)' },
      { id: 'tempo', rotulo: 'Tempo da nota (min)', dica: 'só aparece com mais de uma nota' },
      { id: 'xml', rotulo: 'XML recebido', dica: 'o marcador da nota precisa estar marcado' },
    ],
  },
  {
    grupo: 'Quem solicitou',
    campos: [{ id: 'solicitante', rotulo: 'Solicitado por' }],
  },
];

const VALIDOS = new Set<string>(CAMPOS_FORMULARIO.flatMap((g) => g.campos.map((c) => c.id)));
export const OBRIGATORIOS_PADRAO: CampoObrigatorio[] = ['fornecedor', 'ordemCompra', 'quantidade'];

/** Lista gravada no banco → só os nomes conhecidos (um nome antigo ou digitado errado é ignorado). */
export const limparObrigatorios = (l: readonly string[] | null | undefined): CampoObrigatorio[] =>
  l ? (l.filter((x) => VALIDOS.has(x)) as CampoObrigatorio[]) : [...OBRIGATORIOS_PADRAO];

export const rotuloCampo = (id: CampoObrigatorio) => CAMPOS_FORMULARIO.flatMap((g) => g.campos).find((c) => c.id === id)?.rotulo ?? id;
