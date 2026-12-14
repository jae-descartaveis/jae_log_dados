-- Agendamento (14/12/2026): nos Parâmetros, um marcador por campo do Novo agendamento diz se ele é obrigatório. O que
-- não está marcado é opcional. A data agendada é sempre obrigatória (é ela que põe o agendamento no dia) e não entra
-- na lista. O padrão é o que o formulário já exigia: fornecedor, ordem de compra e volumes de cada nota.
-- Nomes dos campos: os de src/lib/agendamento/obrigatorios.ts.
alter table ag_parametros
  add column if not exists campos_obrigatorios text[] not null default '{fornecedor,ordemCompra,quantidade}';
