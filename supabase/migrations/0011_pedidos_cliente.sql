-- Código do cliente de cada pedido ("Código ERP" do relatório do Fusion, ex.: "1-21239"), decisão de 23/11/2026.
-- Serve para ver se o MESMO cliente recebeu outra entrega depois de uma reentrega que sumiu (malha fina).
-- Só o código: razão social, nome fantasia, endereço e telefone continuam fora do banco.

alter table pedidos add column cliente_codigo text;
create index on pedidos (cliente_codigo);
