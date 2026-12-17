/**
 * Itens da Nova solicitação que o perfil Cadastro marca como obrigatórios nos Parâmetros (14/12/2026, migração 0068).
 * O que não está marcado é opcional. Os nomes são os campos da solicitação (DadosNova). Os documentos exigidos têm o
 * próprio marcador, na lista de cada tipo.
 */
export type CampoObrigatorio =
  | 'fantasia'
  | 'fundacao'
  | 'inscricao_estadual'
  | 'inscricao_municipal'
  | 'ramo'
  | 'cep'
  | 'logradouro'
  | 'endereco_numero'
  | 'complemento'
  | 'bairro'
  | 'uf'
  | 'contato'
  | 'telefone'
  | 'whatsapp'
  | 'email_cliente'
  | 'email_nfe'
  | 'condicao_solicitada'
  | 'compra_mensal'
  | 'observacoes';

/** Sempre obrigatórios (o banco exige): aparecem marcados e travados nos Parâmetros. */
export const SEMPRE_OBRIGATORIOS = ['Tipo de cliente', 'CNPJ / CPF', 'Razão social / nome completo', 'Cidade', 'Limite de crédito solicitado', 'Inscrição estadual (empresa; pessoa física em branco = ISENTO)', 'Duas referências comerciais (empresa)'];

export const CAMPOS_NOVA: { grupo: string; campos: { id: CampoObrigatorio; rotulo: string }[] }[] = [
  {
    grupo: 'Cliente',
    campos: [
      { id: 'fantasia', rotulo: 'Nome fantasia' },
      { id: 'fundacao', rotulo: 'Data de fundação / nascimento' },
      { id: 'inscricao_estadual', rotulo: 'Inscrição estadual' },
      { id: 'inscricao_municipal', rotulo: 'Inscrição municipal' },
      { id: 'ramo', rotulo: 'Ramo de atividade' },
    ],
  },
  {
    grupo: 'Endereço',
    campos: [
      { id: 'cep', rotulo: 'CEP' },
      { id: 'logradouro', rotulo: 'Logradouro' },
      { id: 'endereco_numero', rotulo: 'Número' },
      { id: 'complemento', rotulo: 'Complemento' },
      { id: 'bairro', rotulo: 'Bairro' },
      { id: 'uf', rotulo: 'Estado (UF)' },
    ],
  },
  {
    grupo: 'Contato e crédito',
    campos: [
      { id: 'contato', rotulo: 'Nome do contato' },
      { id: 'telefone', rotulo: 'Telefone' },
      { id: 'whatsapp', rotulo: 'Telefone com etiqueta WhatsApp' },
      { id: 'email_cliente', rotulo: 'E-mail do cliente' },
      { id: 'email_nfe', rotulo: 'E-mail para envio da NF-e' },
      { id: 'condicao_solicitada', rotulo: 'Forma e prazo de pagamento' },
      { id: 'compra_mensal', rotulo: 'Compra mensal prevista' },
      { id: 'observacoes', rotulo: 'Observações para o cadastro' },
    ],
  },
];

const TODOS = CAMPOS_NOVA.flatMap((g) => g.campos);
export const OBRIGATORIOS_PADRAO: CampoObrigatorio[] = ['logradouro', 'endereco_numero', 'bairro', 'uf'];

/** Valor gravado em cli_config ('a,b,c') → lista só com nomes conhecidos. Sem a chave (antes da 0068): o padrão. */
export function lerObrigatorios(valor: string | undefined | null): CampoObrigatorio[] {
  if (valor === undefined || valor === null) return [...OBRIGATORIOS_PADRAO];
  const nomes = new Set(valor.split(',').map((x) => x.trim()));
  return TODOS.filter((c) => nomes.has(c.id)).map((c) => c.id);
}

/** Rótulos dos campos obrigatórios que ficaram em branco. */
export function camposEmBranco(obrigatorios: readonly CampoObrigatorio[], dados: Partial<Record<CampoObrigatorio, string | number | null>>): string[] {
  const ob = new Set(obrigatorios);
  return TODOS.filter((c) => ob.has(c.id)).filter((c) => {
    const v = dados[c.id];
    return v === null || v === undefined || String(v).trim() === '';
  }).map((c) => c.rotulo);
}
