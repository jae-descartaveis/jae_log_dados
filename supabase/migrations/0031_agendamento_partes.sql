-- Agendamento separado em partes (03/12/2026, Treinier: duas NFs do mesmo agendamento vieram em caminhões
-- diferentes). No Recebimento, "Separar notas" move as notas escolhidas para um agendamento novo (a parte 2),
-- com horários, baixa e situação próprios (inclusive Não entregue, para a nota que não veio). A parte guarda
-- aqui o agendamento original; a senha é a mesma. "Juntar de novo" devolve as notas e apaga a parte.
-- Excluir o original deixa as partes como agendamentos comuns (set null).
alter table ag_agendamentos
  add column parte_de bigint references ag_agendamentos(id) on delete set null;

create index ag_agendamentos_parte_de on ag_agendamentos (parte_de) where parte_de is not null;
