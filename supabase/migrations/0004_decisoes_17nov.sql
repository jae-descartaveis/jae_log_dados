-- Decisões do usuário em 17/11/2026 (docs/monitoramento/REGRAS_DE_NEGOCIO.md §8).

-- 1. Uma ocorrência (NF) = um motivo. NF repetida no mesmo dia é erro de preenchimento:
--    mantém a primeira linha importada (menor id). Hoje afeta só a NF 965054 de 20/10.
delete from devolucoes d
using devolucoes d2
where d.data = d2.data and d.nf = d2.nf and d.id > d2.id;

alter table devolucoes drop constraint devolucoes_data_nf_motivo_key;
alter table devolucoes add constraint devolucoes_data_nf_key unique (data, nf);

-- 2. Motivo 29 duplicado: o segundo ("FALTA DE PRODUTO NO ATO DA ENTREGA") é o 30.
update motivos set codigo = 30 where codigo = 29 and descricao = 'FALTA DE PRODUTO NO ATO DA ENTREGA';

-- 3. Texto entre parênteses = transportadora; AG./AGR. = agregado.
alter table entregas rename column motorista_empresa to motorista_transportadora;
alter table entregas rename column ajudante_empresa to ajudante_transportadora;
alter table entregas rename column ajudante2_empresa to ajudante2_transportadora;
alter table entregas add column motorista_agregado boolean;

-- 4. "APOIO X" = rota X (prefixo ou sufixo).
update entregas set rota = btrim(regexp_replace(regexp_replace(rota, '^APOIO\s+', ''), '\s+APOIO$', ''))
where rota ~ '(^APOIO\s|\sAPOIO$)';
update devolucoes set rota = btrim(regexp_replace(regexp_replace(rota, '^APOIO\s+', ''), '\s+APOIO$', ''))
where rota ~ '(^APOIO\s|\sAPOIO$)';

-- 5. Reimportação absorve só o que mudou: guarda o "antes/depois" de cada alteração.
alter table importacoes add column alteracoes jsonb not null default '[]';
