-- Pedidos de cada operação, lidos dos romaneios do Fusion DMS (docs/monitoramento/RELATORIOS_PDF.md, Parte B).
-- Objetivo: saber qual NF esteve em qual rota, em qual dia. Só o necessário é guardado:
-- nada de nome, endereço ou telefone de cliente.

alter type origem_carga add value if not exists 'fusion_dms';

create table pedidos (
  id             bigint generated always as identity primary key,
  data           date not null,            -- data da OPERAÇÃO (a da planilha diária)
  id_carga       text not null,            -- romaneio do Fusion = ID de carga da planilha
  ordem          int,                      -- posição na rota
  pedido         text not null,            -- código do pedido
  nf             text not null,            -- número da NF
  valor          numeric(12,2),            -- valor do pedido
  importacao_id  bigint references importacoes(id),
  atualizado_em  timestamptz not null default now(),
  unique (data, id_carga, pedido)          -- a mesma NF em outro dia = nova saída para entrega
);
create index on pedidos (nf);
create index on pedidos (data, id_carga);

alter table pedidos enable row level security;
create policy leitura on pedidos for select using (papel_atual() is not null);
create policy escrita on pedidos for all using (papel_atual() in ('admin','operador')) with check (papel_atual() in ('admin','operador'));
