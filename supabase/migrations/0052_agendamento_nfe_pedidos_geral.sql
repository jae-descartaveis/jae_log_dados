-- Agendamento, 10/12/2026: botão geral "Buscar notas na contabilidade" (Agenda e Recebimento).
-- A 0051 criou ag_nfe_pedidos só para pedidos de uma NF. Aqui entra o tipo:
--   'nf'    = botão "Buscar agora" nos itens de uma NF (precisa de nf, fornecedor e data_agenda);
--   'geral' = a mesma sincronização dos horários fixos (últimos 5 dias), sem nota.
-- Regras em src/lib/agendamento/nfe.ts (atenderPedidosNfe).

alter table ag_nfe_pedidos add column tipo text not null default 'nf' check (tipo in ('nf', 'geral'));
alter table ag_nfe_pedidos alter column nf drop not null;
alter table ag_nfe_pedidos alter column fornecedor drop not null;
alter table ag_nfe_pedidos alter column data_agenda drop not null;
alter table ag_nfe_pedidos add constraint ag_nfe_pedidos_alvo
  check (tipo = 'geral' or (nf is not null and fornecedor is not null and data_agenda is not null));
