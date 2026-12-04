-- Perfil "Operador + Fiscal" no Agendamento (04/12/2026): operador que também assina o Relatório de
-- Movimentação. Guardado como papel_agendamento = 'operador' + fiscal_agendamento = true, para não mexer no
-- enum papel_usuario nem nas regras de acesso (RLS) que já tratam operador. Assinam: administrador do
-- Agendamento e Operador + Fiscal. Só o administrador de usuários altera (política "admin" de perfis).
alter table perfis add column if not exists fiscal_agendamento boolean not null default false;
