-- Agendamento (14/12/2026): desfaz a 0066. Os campos obrigatórios eram para a Nova solicitação do Cadastro de
-- Clientes, não para o Novo agendamento. O formulário do Agendamento volta a exigir fornecedor, data, OC e volumes.
alter table ag_parametros drop column if exists campos_obrigatorios;
