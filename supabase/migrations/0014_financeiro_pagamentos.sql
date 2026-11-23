-- Aba Financeiro: entradas por forma de pagamento ("Tipo Pgto." do Fusion), por operação.
-- Entradas = valor das NFs no romaneio que NÃO voltaram no mesmo dia (mesma regra de financeiro_operacoes).

create or replace function financeiro_pagamentos(de date, ate date)
returns table (data date, id_carga text, tipo_pagamento text, valor_entregue numeric, pedidos bigint)
language sql stable
as $$
  select p.data, p.id_carga, p.tipo_pagamento, sum(coalesce(p.valor, 0)), count(*)::bigint
  from pedidos p
  where p.data between de and ate
    and not exists (select 1 from devolucoes d where d.nf = p.nf and d.data = p.data)
  group by p.data, p.id_carga, p.tipo_pagamento
  order by 1, 2, 3
$$;

grant execute on function financeiro_pagamentos(date, date) to authenticated;
