-- Tipo de pagamento de cada pedido ("Tipo Pgto." do relatório do Fusion, ex.: "BLT" = boleto), 23/11/2026.
-- Aba Financeiro: entradas por forma de pagamento.

alter table pedidos add column tipo_pagamento text;
