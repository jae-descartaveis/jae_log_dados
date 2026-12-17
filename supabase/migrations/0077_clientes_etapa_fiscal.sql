-- Cadastro de Clientes (17/12/2026): etapa nova do Fiscal, logo depois da solicitação da vendedora.
-- Só os valores novos dos tipos: o Postgres não deixa usar um valor de enum na mesma transação em que ele foi criado,
-- por isso o resto (colunas, funções) está na 0078.
--   cli_etapa 'fiscal': a solicitação espera o Fiscal responder Pessoa e Tipo de contribuinte e liberar.
--   cli_perfil 'fiscal': autor do histórico quando quem libera é do Fiscal (não tem perfil no módulo de clientes).

alter type public.cli_etapa add value if not exists 'fiscal' before 'recebida';
alter type public.cli_perfil add value if not exists 'fiscal';
