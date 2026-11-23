-- Pedidos que SAÍRAM do romaneio no Fusion (decisão de 23/11/2026). No Fusion, a NF que volta para reentrega
-- sai do romaneio original; se nunca for posta num romaneio novo (cancelada/refaturada fora do Fusion), ela
-- some do Fusion inteiro. Guardar a linha removida preserva o código do cliente e o valor dessa NF, usados
-- nas regras de refaturamento (56) e entrega presumida (53).

create table pedidos_removidos (
  id             bigint generated always as identity primary key,
  data           date not null,
  id_carga       text not null,
  ordem          int,
  pedido         text not null,
  nf             text not null,
  valor          numeric(12,2),
  cliente_codigo text,
  tipo_pagamento text,
  removido_em    timestamptz not null default now(),
  importacao_id  bigint references importacoes(id)
);
create index on pedidos_removidos (nf);

alter table pedidos_removidos enable row level security;
create policy leitura on pedidos_removidos for select using (papel_atual() is not null);
create policy escrita on pedidos_removidos for all using (papel_atual() in ('admin','operador')) with check (papel_atual() in ('admin','operador'));
