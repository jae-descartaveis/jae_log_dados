-- Devoluções (07/12/2026): segunda caixa, "Liberado", ao lado de "Avaliado" (a antiga "Analisada", colunas analisada_*).
-- Marcada só pelo administrador do Agendamento ou pelo Operador + Fiscal, e só depois de avaliada.
-- Gravada pelo servidor (chave secreta, depois de conferir o perfil); a leitura segue a política "leitura" (0036).
alter table ag_devolucoes add column if not exists liberada_em timestamptz;
alter table ag_devolucoes add column if not exists liberada_por uuid;
alter table ag_devolucoes add column if not exists liberada_por_nome text;
