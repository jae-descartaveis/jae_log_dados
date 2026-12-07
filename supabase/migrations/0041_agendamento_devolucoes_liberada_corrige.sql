-- Correção (07/12/2026): no banco, a versão 0039 foi aplicada com o conteúdo antigo (subida/descida, já desfeito no
-- código), então a 0039 atual (colunas do "Liberado") nunca rodou. Aqui: as colunas do Liberado e a remoção da
-- tabela de PDFs revisados que sobrou da versão desfeita. O bucket "devolucoes" (vazio) fica: o Supabase não deixa
-- apagar bucket por SQL; dá para remover pelo painel (Storage).
alter table ag_devolucoes add column if not exists liberada_em timestamptz;
alter table ag_devolucoes add column if not exists liberada_por uuid;
alter table ag_devolucoes add column if not exists liberada_por_nome text;

drop table if exists ag_devolucoes_retornos;
