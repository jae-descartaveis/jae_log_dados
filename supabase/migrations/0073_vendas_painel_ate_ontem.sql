-- Vendas (16/12/2026): o Painel de Vendas fecha sempre no dia anterior (D-1). As notas de hoje não entram no
-- realizado, nos clientes nem na projeção do Painel: ficam só no Ao vivo (Parcial), que mostra os pedidos do dia.
-- Muda vd_base_mes: 'ate', 'f', 'c' e 'cli' passam a ler só data < p_hoje (para meses passados não muda nada).
create or replace function vd_base_mes(p_mes text, p_hoje date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ini date := to_date(p_mes || '-01', 'YYYY-MM-DD');
  fim date := (to_date(p_mes || '-01', 'YYYY-MM-DD') + interval '1 month')::date;
  d_ontem date;
  r jsonb;
begin
  select max(data) into d_ontem from vd_faturado where data >= ini and data < fim and data < p_hoje;
  select jsonb_build_object(
    'ate', d_ontem,
    'ontem', d_ontem,
    'desde', (select min(mes) from vd_cliente_mes),
    'f', coalesce((select jsonb_agg(jsonb_build_array(vendedora, categoria, venda, custo, notas)) from (
            select vendedora, categoria, round(sum(venda), 2) venda, round(sum(custo), 2) custo,
                   count(distinct nota) filter (where venda > 0) notas
            from vd_faturado where data >= ini and data < fim and data < p_hoje group by 1, 2) x), '[]'),
    'fh', coalesce((select jsonb_agg(jsonb_build_array(vendedora, categoria, venda)) from (
            select vendedora, categoria, round(sum(venda), 2) venda
            from vd_faturado where data >= ini and data < fim and data < p_hoje group by 1, 2) x), '[]'),
    'c', coalesce((select jsonb_agg(jsonb_build_array(vendedora, cli_cod, categoria, venda)) from (
            select vendedora, cli_cod, categoria, round(sum(venda), 2) venda
            from vd_faturado where data >= ini and data < fim and data < p_hoje group by 1, 2, 3) x), '[]'),
    'cli', coalesce((select jsonb_agg(jsonb_build_array(cli_cod, cliente)) from (
            select cli_cod, max(cliente) cliente from vd_faturado where data >= ini and data < fim and data < p_hoje group by 1) x), '[]'),
    'h', coalesce((select jsonb_agg(jsonb_build_array(cli_cod, categoria, mes)) from (
            select cli_cod, categoria, max(mes) mes from (
              select cli_cod, categoria, mes from vd_cliente_mes where mes < p_mes group by 1, 2, 3 having sum(venda) > 0
              union all
              select cli_cod, 'T', mes from vd_cliente_mes where mes < p_mes group by 1, 3 having sum(venda) > 0) y
            group by 1, 2) x), '[]'),
    'of', coalesce((select jsonb_agg(jsonb_build_array(vendedora, categoria, venda, custo)) from (
            select vendedora, categoria, round(sum(venda), 2) venda, round(sum(custo), 2) custo
            from vd_faturado where data = d_ontem group by 1, 2) x), '[]'),
    -- Positivação: cliente com venda líquida positiva no dia que ainda não tinha comprado com a mesma vendedora no
    -- mês (na categoria; 'T' = em nenhuma categoria).
    'op', coalesce((select jsonb_agg(jsonb_build_array(vendedora, cli_cod, categoria)) from (
            select d.vendedora, d.cli_cod, d.categoria from (
              select vendedora, cli_cod, categoria from vd_faturado where data = d_ontem group by 1, 2, 3 having sum(venda) > 0
              union all
              select vendedora, cli_cod, 'T' from vd_faturado where data = d_ontem group by 1, 2 having sum(venda) > 0) d
            where not exists (
              select 1 from vd_faturado a where a.data >= ini and a.data < d_ontem and a.vendedora = d.vendedora
                and a.cli_cod = d.cli_cod and (d.categoria = 'T' or a.categoria = d.categoria)
              group by a.data having sum(a.venda) > 0)) x), '[]'),
    'cart', coalesce((select jsonb_agg(jsonb_build_array(vendedora, cli_cod, razao)) from vd_clientes
            where status between 0 and 3 and vendedora is not null), '[]'),
    'dias', coalesce((select jsonb_agg(jsonb_build_array(data, util) order by data) from vd_calendario where data >= ini and data < fim), '[]')
  ) into r;
  return r;
end $$;
revoke all on function vd_base_mes(text, date) from public, anon, authenticated;
