-- Aba Financeiro (item 73, regra 51): valores por operação (romaneio) num intervalo de datas.
--  - valor_romaneio: soma do "Valor Pedido" das NFs no romaneio do Fusion;
--  - valor_devolvido: parte desse valor cujas NFs voltaram NO MESMO DIA (base de devoluções). As
--    reentregas que o Fusion tira do romaneio original já nem entram em valor_romaneio;
--  - frete: "CUSTO / FRETE" do romaneio (custos_romaneio).
-- Entradas (valor entregue) = valor_romaneio - valor_devolvido. Roda com as permissões de quem chama (RLS).

create or replace function financeiro_operacoes(de date, ate date)
returns table (data date, id_carga text, pedidos_fusion bigint, valor_romaneio numeric, valor_devolvido numeric, nfs_devolvidas bigint, frete numeric)
language sql stable
as $$
  with p as (
    select
      p.data,
      p.id_carga,
      count(*) as n,
      sum(coalesce(p.valor, 0)) as v,
      sum(coalesce(p.valor, 0)) filter (where dv.nf is not null) as dev,
      count(*) filter (where dv.nf is not null) as ndev
    from pedidos p
    left join (select distinct nf, data from devolucoes where data between de and ate) dv on dv.nf = p.nf and dv.data = p.data
    where p.data between de and ate
    group by p.data, p.id_carga
  )
  select
    coalesce(p.data, c.data),
    coalesce(p.id_carga, c.id_carga),
    coalesce(p.n, 0)::bigint,
    coalesce(p.v, 0),
    coalesce(p.dev, 0),
    coalesce(p.ndev, 0)::bigint,
    c.custo
  from p
  full join (select * from custos_romaneio where data between de and ate) c on c.data = p.data and c.id_carga = p.id_carga
  order by 1, 2
$$;

grant execute on function financeiro_operacoes(date, date) to authenticated;
