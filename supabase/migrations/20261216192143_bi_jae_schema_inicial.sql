-- Copia do historico do Supabase: migracao do BI Vendas aplicada direto no banco em 16/12/2026 (ja esta no ar).

create schema if not exists bi;
revoke all on schema bi from anon, authenticated;

create table bi.vendas_itens (
  id bigint generated always as identity primary key,
  dia date not null,
  sup_cod int, sup_nome text, ven_cod1 int, ven_nome text,
  cli_cod int, cli_raz text, cli_par1 int, cli_pessoa int, gru_cli int,
  for_cod int, grupo_cod int, grupo_desc text, subgrupo_cod int, subgrupo_desc text,
  pro_cod int, pro_desc text, pro_outro text,
  nfs_doc text, media_prazo_dias int, prazo_pag text, modo_cobr text, nfs_ts text, nfs_uni text,
  multiplicador numeric,
  sum_peso numeric, sum_qtd numeric, sum_custo numeric, sum_venda numeric,
  dv_sum_peso numeric, dv_sum_qtd numeric, dv_sum_custo numeric, dv_sum_venda numeric
);
create index vendas_itens_dia_idx on bi.vendas_itens (dia);
create index vendas_itens_cli_idx on bi.vendas_itens (cli_cod, dia);

create table bi.sync_dias (
  dia date primary key,
  status text not null check (status in ('ok','diferente','erro')),
  total_resumo numeric, total_itens numeric, linhas int,
  atualizado_em timestamptz not null default now()
);

create table bi.clientes (
  cli_cod int primary key,
  cli_raz text, cli_par1 int, gru_cli int, cli_est text, ven_cod int,
  dat_cad date, data_primeira_compra date, data_ultima_compra date,
  atualizado_em timestamptz not null default now()
);

create table bi.cache (
  chave text primary key,
  dados jsonb not null,
  gerado_em timestamptz not null default now()
);

alter table bi.vendas_itens enable row level security;
alter table bi.sync_dias enable row level security;
alter table bi.clientes enable row level security;
alter table bi.cache enable row level security;
comment on schema bi is 'BI de vendas da JAE (criado em 16/12/2026). Independente das tabelas public.*; remover com drop schema bi cascade.';
