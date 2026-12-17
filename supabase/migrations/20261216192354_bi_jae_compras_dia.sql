-- Copia do historico do Supabase: migracao do BI Vendas aplicada direto no banco em 16/12/2026 (ja esta no ar).

create table if not exists bi.compras_dia (
  cli_cod int not null,
  dia date not null,
  primary key (cli_cod, dia)
);
create index if not exists compras_dia_dia_idx on bi.compras_dia (dia);
alter table bi.compras_dia enable row level security;
comment on table bi.compras_dia is 'Dias em que cada cliente comprou (venda positiva). Base para novo/reativado.';
