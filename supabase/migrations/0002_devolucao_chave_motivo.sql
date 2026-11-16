-- Uma mesma NF pode ter mais de uma ocorrência no mesmo dia com motivos diferentes
-- (ex.: NF 965054 em 20/10/2026: "falta de tempo hábil" e "falta de produto").
-- O Excel conta as duas; a chave passa a ser data + NF + motivo. Ver REGRAS_DE_NEGOCIO §5.

update devolucoes set motivo = '' where motivo is null;
alter table devolucoes alter column motivo set default '';
alter table devolucoes alter column motivo set not null;

alter table devolucoes drop constraint devolucoes_data_nf_key;
alter table devolucoes add constraint devolucoes_data_nf_motivo_key unique (data, nf, motivo);
