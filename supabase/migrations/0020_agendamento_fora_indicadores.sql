-- Agendamentos do sistema antigo que nunca tiveram baixa, reagendamento nem cancelamento (25/11/2026):
-- passam a cancelados, mas NÃO entram em nenhum indicador (nem como cancelamento). A marca fica no próprio
-- agendamento, com o motivo, para a tela mostrar e os indicadores pularem.

alter table ag_agendamentos
  add column fora_indicadores    boolean not null default false,
  add column motivo_cancelamento text;
