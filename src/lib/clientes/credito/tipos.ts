/**
 * Agente de crédito (migração 0071): tipos e catálogo de fatores. Sem 'server-only': a tela de Parâmetros e o painel
 * da análise usam o catálogo para mostrar nomes legíveis.
 */

export type ValorFator = string | number | null;
/** Fatores normalizados que as regras leem, ex.: { "receita.situacao": "ATIVA", "serasa.score": 712 }. */
export type Fatores = Record<string, ValorFator>;

export type Fonte = 'receita' | 'sintegra' | 'serasa' | 'sig' | 'documentos' | 'pedido';
export const FONTES_CONSULTADAS: Fonte[] = ['receita', 'sintegra', 'serasa', 'sig'];
export const NOME_FONTE: Record<Fonte, string> = {
  receita: 'Receita Federal',
  sintegra: 'Sintegra (inscrição estadual)',
  serasa: 'Serasa',
  sig: 'Histórico na JAE (SIG2000)',
  documentos: 'Documentos da solicitação',
  pedido: 'Pedido do vendedor',
};

/** Resultado de uma consulta a um portal. */
export interface ResultadoFonte {
  fonte: Fonte;
  /** A fonte tem credencial/contrato no servidor. Sem isso, não é falha: é "não configurada". */
  configurada: boolean;
  ok: boolean;
  /** Não se aplica a este cliente (ex.: Sintegra para pessoa física sem IE). Conta como respondida. */
  naoSeAplica?: boolean;
  erro: string;
  /** Linhas curtas para a tela ("Situação: ATIVA", "Score: 712"). */
  resumo: string[];
  fatores: Fatores;
  ms: number;
  /** Resposta crua do portal, cortada (só Serasa, para conferir o mapeamento). Não vai para a IA. */
  bruto?: string;
  /** Reaproveitada de uma consulta recente do mesmo documento (não gerou cobrança). */
  reaproveitada?: string;
  /** Ambiente da Serasa da consulta real (uat/prod), para o reuso não misturar homologação com produção. */
  ambiente?: string;
}

export type Operador = '<' | '<=' | '>' | '>=' | '=' | '<>' | 'contem' | 'vazio' | 'preenchido';
export type Efeito = 'recusar' | 'analista' | 'limite_maximo' | 'pontos';

export interface Regra {
  id: number;
  ordem: number;
  ativo: boolean;
  tipoCliente: 'PJ' | 'PF' | 'todos';
  nome: string;
  fator: string;
  operador: Operador;
  valor: string;
  efeito: Efeito;
  parametro: number | null;
  explicacao: string;
}

export type ResultadoRegra = 'acionada' | 'nao_acionada' | 'sem_dado';

export interface RegraAvaliada {
  id: number;
  nome: string;
  fator: string;
  efeito: Efeito;
  parametro: number | null;
  resultado: ResultadoRegra;
  /** Valor do fator no momento da análise. */
  valor: ValorFator;
}

export type Decisao = 'aprovada' | 'recusada';

/** Decisão anterior do setor de cadastro, usada como referência. */
export interface CasoSemelhante {
  numero: number;
  decisao: Decisao;
  tipo: 'PJ' | 'PF';
  uf: string;
  cnae: string;
  limiteSolicitado: number;
  limiteAprovado: number | null;
  condicao: string;
  motivo: string;
  parecer: string;
  decididaEm: string;
  /** 0 a 1. */
  semelhanca: number;
}

export type Recomendacao = 'aprovar' | 'recusar' | 'analista';
export const NOME_RECOMENDACAO: Record<Recomendacao, string> = {
  aprovar: 'Aprovar',
  recusar: 'Recusar (uma pessoa confirma)',
  analista: 'Analisar no setor de cadastro',
};

export interface Analise {
  id: string;
  solicitacaoId: string;
  origem: 'automatica' | 'manual';
  situacao: 'rodando' | 'concluida' | 'erro';
  criadaEm: string;
  concluidaEm: string | null;
  consultas: ResultadoFonte[];
  fatores: Fatores;
  regras: RegraAvaliada[];
  casos: CasoSemelhante[];
  recomendacao: Recomendacao | null;
  limiteSugerido: number | null;
  condicaoSugerida: string;
  confianca: number | null;
  parecer: string;
  encaminhamento: string;
  aprovadaAutomaticamente: boolean;
  modelo: string;
  erro: string;
}

/**
 * Fatores que o agente calcula, para a tela de regras. Tipo "numero" compara como número; "texto" como texto
 * (maiúsculas não importam). Novos fatores entram aqui e na fonte que os calcula.
 */
export const FATORES: { chave: string; nome: string; tipo: 'numero' | 'texto'; dica?: string }[] = [
  { chave: 'receita.situacao', nome: 'Receita: situação cadastral', tipo: 'texto', dica: 'ATIVA, SUSPENSA, INAPTA, BAIXADA, NULA' },
  { chave: 'receita.idade_meses', nome: 'Receita: idade da empresa (meses)', tipo: 'numero' },
  { chave: 'receita.capital_social', nome: 'Receita: capital social (R$)', tipo: 'numero' },
  { chave: 'receita.porte', nome: 'Receita: porte', tipo: 'texto', dica: 'MICRO EMPRESA, EMPRESA DE PEQUENO PORTE, DEMAIS' },
  { chave: 'receita.simples', nome: 'Receita: optante do Simples', tipo: 'texto', dica: 'sim / nao' },
  { chave: 'receita.mei', nome: 'Receita: MEI', tipo: 'texto', dica: 'sim / nao' },
  { chave: 'receita.cnae', nome: 'Receita: CNAE principal', tipo: 'texto' },
  { chave: 'receita.uf_confere', nome: 'Receita: UF igual à da solicitação', tipo: 'texto', dica: 'sim / nao' },
  { chave: 'sintegra.situacao', nome: 'Sintegra: situação da IE', tipo: 'texto', dica: 'habilitada, nao_habilitada, sem_ie' },
  { chave: 'sintegra.ie_confere', nome: 'Sintegra: IE igual à informada', tipo: 'texto', dica: 'sim / nao' },
  { chave: 'sintegra.restricao', nome: 'Sintegra: restrição como destinatário na UF', tipo: 'texto', dica: 'sim / nao' },
  { chave: 'serasa.score', nome: 'Serasa: score (0 a 1000)', tipo: 'numero' },
  { chave: 'serasa.pendencias_qtd', nome: 'Serasa: pendências financeiras (quantidade)', tipo: 'numero' },
  { chave: 'serasa.pendencias_valor', nome: 'Serasa: pendências financeiras (R$)', tipo: 'numero' },
  { chave: 'serasa.protestos_qtd', nome: 'Serasa: protestos (quantidade)', tipo: 'numero' },
  { chave: 'serasa.protestos_valor', nome: 'Serasa: protestos (R$)', tipo: 'numero' },
  { chave: 'serasa.cheques_sem_fundo', nome: 'Serasa: cheques sem fundo', tipo: 'numero' },
  { chave: 'serasa.acoes_judiciais', nome: 'Serasa: ações judiciais', tipo: 'numero' },
  { chave: 'serasa.recuperacao_judicial', nome: 'Serasa: recuperação judicial ou falência', tipo: 'texto', dica: 'sim / nao' },
  { chave: 'serasa.prob_inadimplencia', nome: 'Serasa: probabilidade de inadimplência (%)', tipo: 'numero' },
  { chave: 'serasa.limite_sugerido', nome: 'Serasa: limite de crédito sugerido (R$)', tipo: 'numero' },
  { chave: 'sig.ja_cliente', nome: 'SIG: já é cliente', tipo: 'texto', dica: 'sim / nao' },
  { chave: 'sig.titulos_abertos_valor', nome: 'SIG: títulos em aberto (R$)', tipo: 'numero' },
  { chave: 'sig.titulos_vencidos_valor', nome: 'SIG: títulos vencidos (R$)', tipo: 'numero' },
  { chave: 'sig.titulos_vencidos_qtd', nome: 'SIG: títulos vencidos (quantidade)', tipo: 'numero' },
  { chave: 'sig.maior_atraso_dias', nome: 'SIG: maior atraso em 12 meses (dias)', tipo: 'numero' },
  { chave: 'sig.atraso_medio_dias', nome: 'SIG: atraso médio em 12 meses (dias)', tipo: 'numero' },
  { chave: 'sig.pago_em_dia_pct', nome: 'SIG: títulos pagos em dia em 12 meses (%)', tipo: 'numero' },
  { chave: 'sig.faturado_12m', nome: 'SIG: faturado em 12 meses (R$)', tipo: 'numero' },
  { chave: 'sig.limite_atual', nome: 'SIG: limite de crédito atual (R$)', tipo: 'numero' },
  { chave: 'sig.bom_pagador', nome: 'SIG: bom pagador (90%+ em dia, atraso até 15 dias, nada vencido)', tipo: 'texto', dica: 'sim / nao' },
  { chave: 'sig.judicial', nome: 'SIG: título em cobrança judicial', tipo: 'texto', dica: 'sim / nao' },
  { chave: 'documentos.obrigatorios_faltando', nome: 'Documentos obrigatórios sem arquivo', tipo: 'numero' },
  { chave: 'documentos.nao_conferidos', nome: 'Documentos ainda não conferidos', tipo: 'numero' },
  { chave: 'pedido.limite_solicitado', nome: 'Limite solicitado (R$)', tipo: 'numero' },
  { chave: 'pedido.compra_mensal', nome: 'Compra mensal prevista (R$)', tipo: 'numero' },
  { chave: 'historico.limite_usual', nome: 'Memória SIG: limite mediano de clientes parecidos (R$)', tipo: 'numero' },
  { chave: 'historico.limite_alto_usual', nome: 'Memória SIG: limite alto usual (3º quartil) de clientes parecidos (R$)', tipo: 'numero' },
  { chave: 'historico.pct_a_prazo', nome: 'Memória SIG: clientes parecidos cadastrados a prazo (%)', tipo: 'numero' },
  { chave: 'historico.acima_do_usual', nome: 'Memória SIG: pedido acima de 2x o limite alto usual', tipo: 'texto', dica: 'sim / nao' },
  { chave: 'historico.pct_atraso', nome: 'Memória SIG: clientes parecidos com atraso acima de 15 dias (%)', tipo: 'numero' },
  { chave: 'historico.rede_limite', nome: 'Memória SIG: maior limite de outra unidade da mesma raiz de CNPJ (R$)', tipo: 'numero' },
];

/** Cliente já cadastrado no SIG (tabela cli_credito_historico, migração 0076): a condição que o setor deu. */
export interface ClienteHistorico {
  sigCod: number;
  cnpj: string;
  razao: string;
  porte: string;
  capitalSocial: number;
  idadeMeses: number | null;
  cnae: string;
  cnaeDescricao: string;
  mei: boolean;
  limite: number;
  modoCobranca: string;
  prazo: string;
  cadastradoEm: string;
  /** Como está pagando (rotina diária, 35+ dias de cadastro): maior atraso em dias; null = ainda sem histórico. */
  maiorAtrasoDias?: number | null;
}

/** Como a JAE costuma cadastrar clientes parecidos (perfilHistorico, regras.ts). */
export interface PerfilHistorico {
  /** Qual recorte foi usado, ex.: "CNAE 56 + MICRO EMPRESA". */
  segmento: string;
  n: number;
  p25: number;
  mediana: number;
  p75: number;
  pctPrazo: number;
  prazoComum: string;
  /** Dos parecidos que já têm histórico de pagamento: quantos são e % com atraso acima de 15 dias. */
  comHistorico: number;
  pctAtraso: number | null;
  /** Outras unidades da mesma raiz de CNPJ já cadastradas. */
  rede: ClienteHistorico[];
  /** Os mais parecidos, para a IA citar. */
  exemplos: ClienteHistorico[];
}

export const NOME_FATOR = new Map(FATORES.map((f) => [f.chave, f.nome]));

export const NOME_EFEITO: Record<Efeito, string> = {
  recusar: 'Recomenda recusar',
  analista: 'Manda para o setor',
  limite_maximo: 'Limite máximo de',
  pontos: 'Soma pontos',
};

export const NOME_OPERADOR: Record<Operador, string> = {
  '<': 'menor que',
  '<=': 'menor ou igual a',
  '>': 'maior que',
  '>=': 'maior ou igual a',
  '=': 'igual a',
  '<>': 'diferente de',
  contem: 'contém',
  vazio: 'sem valor',
  preenchido: 'com valor',
};
