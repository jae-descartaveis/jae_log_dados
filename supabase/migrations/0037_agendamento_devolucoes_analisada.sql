-- Devoluções (04/12/2026): marcação "Analisada", feita só pelo administrador do Agendamento ou pelo Operador + Fiscal.
-- Gravada pelo servidor (chave secreta, depois de conferir o perfil); a leitura segue a política "leitura" (0036).
alter table ag_devolucoes add column if not exists analisada_em timestamptz;
alter table ag_devolucoes add column if not exists analisada_por uuid;
alter table ag_devolucoes add column if not exists analisada_por_nome text;
