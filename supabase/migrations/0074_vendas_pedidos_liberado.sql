-- Vendas (16/12/2026): a Parcial do dia segue o Gerencial do SIG (menu 516). "Pedidos a faturar" = soma, item a item,
-- da quantidade liberada × (preço unitário − desconto em valor). O valor depende do que está liberado, então o cache
-- dos itens passa a ter a chave pedido + valor liberado do pedido (liberar ou cortar um item muda a chave e o pedido é
-- relido). vd_pedidos_itens (chave pedido + total) deixa de ser usada.
create table if not exists vd_pedidos_lib (
  pedido bigint not null,
  liberado numeric not null,
  data date not null,
  padrao numeric not null,
  papel numeric not null,
  criado_em timestamptz not null default now(),
  primary key (pedido, liberado)
);
create index if not exists vd_pedidos_lib_data on vd_pedidos_lib (data);
alter table vd_pedidos_lib enable row level security;
