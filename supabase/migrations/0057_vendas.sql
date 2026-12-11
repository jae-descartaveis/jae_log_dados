-- Módulo Vendas (11/12/2026): sétimo sistema do portal. Junta o Painel de Vendas (mês faturado: metas, markup,
-- clientes, carteira) e a Parcial de Vendas (pedidos de hoje contra a meta do dia), que eram dois artefatos com cópias
-- separadas das mesmas tabelas. Aqui as tabelas de referência (equipes, Chamex, metas, dias úteis) existem uma vez só
-- e o faturado vem do SIG2000 pelo robô (scripts/vendas/coletar-sig.ts). Regras em docs/vendas/REGRAS.md.

-- ---------------------------------------------------------------- acesso
alter table perfis add column if not exists papel_vendas papel_usuario;  -- null = sem acesso ao Vendas
-- O que a pessoa enxerga: 'todas', 'gerencia:<nome>' ou 'supervisao:<nome>' (nomes de vd_equipes); null = nenhuma
-- tela. Administrador do Vendas e administrador de usuários veem tudo, qualquer que seja este campo.
alter table perfis add column if not exists vendas_visao text;
update perfis set papel_vendas = 'admin' where administrador and papel_vendas is null;

create or replace function papel_vendas_atual() returns papel_usuario
language sql stable security definer set search_path = public as $$
  select papel_vendas from perfis where id = auth.uid() and ativo
$$;

-- Lê as tabelas de dados direto do banco só quem vê tudo. Gerentes e supervisoras recebem os números já recortados
-- pelo servidor (lib/vendas/visao.ts), que confere a visão antes de montar a tela.
create or replace function vd_ve_tudo() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel_vendas is not null and (administrador or papel_vendas = 'admin' or vendas_visao = 'todas')
                   from perfis where id = auth.uid() and ativo), false)
$$;

-- ---------------------------------------------------------------- referência (tela Parâmetros)
-- Equipes: a planilha VENDEDORAS POR EQUIPE. vendedora = nome no SIG (VEN_NOME). gerencia já com o nome de exibição
-- (EMPRESA para os representantes, SEM GERÊNCIA para quem só entra no total geral). acompanha_gerencia: a linha aparece
-- na aba dessa gerência só para acompanhamento, fora do total dela (ANAMARIA2 na Lisandra).
create table if not exists vd_equipes (
  vendedora text primary key,
  supervisao text not null,
  gerencia text not null,
  acompanha_gerencia text,
  atualizado_em timestamptz not null default now()
);

-- Códigos Chamex (PRO_OUTRO): item com código aqui é Papel; o resto é Padrão.
create table if not exists vd_chamex (
  codigo text primary key,
  descricao text
);

-- Metas em R$ por mês ('AAAA-MM'). nivel: gerencia (chave = gerência), supervisao (chave = 'gerência|supervisão') ou
-- vendedora (chave = nome no SIG). A meta da gerência não é a soma das supervisões.
create table if not exists vd_metas (
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  nivel text not null check (nivel in ('gerencia', 'supervisao', 'vendedora')),
  chave text not null,
  meta_padrao numeric not null default 0,
  meta_papel numeric not null default 0,
  atualizado_em timestamptz not null default now(),
  primary key (mes, nivel, chave)
);

-- Meta de markup por categoria (S = Padrão, P = Papel), em fração (0,65 = 65%).
create table if not exists vd_metas_markup (
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  categoria text not null check (categoria in ('S', 'P')),
  markup numeric not null,
  primary key (mes, categoria)
);

-- Dias úteis: um registro por dia. O robô cria os dias do mês (seg a sex, menos os feriados do SIG); a tela
-- Parâmetros marca e desmarca (a empresa define, ex.: 20 dias úteis em dezembro/2026).
create table if not exists vd_calendario (
  data date primary key,
  util boolean not null,
  definido_por text not null default 'robo' check (definido_por in ('robo', 'usuario'))
);

-- ---------------------------------------------------------------- dados do SIG (robô)
-- Faturado: gerencial de vendas do SIG2000 (notas faturadas, empresa 1), somado por dia, nota, vendedora, cliente e
-- categoria. É a base do Painel e da Parcial (o mesmo faturado nas duas telas).
create table if not exists vd_faturado (
  data date not null,
  nota text not null,
  vendedora text not null,           -- VEN_NOME
  ven_cod int,                       -- VEN_COD1
  supervisor_sig text,               -- SUP_NOME (só informativo: a hierarquia vem de vd_equipes)
  cli_cod int not null,
  cliente text,
  categoria text not null check (categoria in ('S', 'P')),
  venda numeric not null default 0,
  custo numeric not null default 0,
  itens int not null default 0,
  primary key (data, nota, vendedora, cli_cod, categoria)
);
create index if not exists vd_faturado_vendedora on vd_faturado (vendedora, data);
create index if not exists vd_faturado_cliente on vd_faturado (cli_cod, data);

-- Histórico por mês (cliente × vendedora × categoria), para classificar clientes (novo, recuperado, frequente) sem
-- guardar cada nota antiga. O robô regrava os meses que relê; vd_faturado guarda o detalhe só dos meses recentes.
create table if not exists vd_cliente_mes (
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  vendedora text not null,
  cli_cod int not null,
  categoria text not null check (categoria in ('S', 'P')),
  venda numeric not null default 0,
  primary key (mes, vendedora, cli_cod, categoria)
);

-- Vendedoras do SIG (código → nome), para ligar a carteira (cadastro de clientes traz só o VEN_COD).
create table if not exists vd_vendedores (
  ven_cod int primary key,
  nome text not null,
  atualizado_em timestamptz not null default now()
);
create index if not exists vd_cliente_mes_cliente on vd_cliente_mes (cli_cod, mes);

-- Carteira: cadastro de clientes do SIG (empresa 1) com a vendedora dona. status: 0 Normal, 1 Venda suspensa,
-- 2 Bloqueado, 3 Inativo (outros não entram na carteira).
create table if not exists vd_clientes (
  cli_cod int primary key,
  razao text,
  ven_cod int,
  vendedora text,
  status int,
  atualizado_em timestamptz not null default now()
);

-- Pedidos de hoje: os itens de cada pedido separados em Padrão e Papel, guardados para a próxima atualização não
-- reler o que não mudou (chave pedido + total: pedido alterado vira outra linha).
create table if not exists vd_pedidos_itens (
  pedido bigint not null,
  total numeric not null,
  data date not null,
  padrao numeric not null,
  papel numeric not null,
  criado_em timestamptz not null default now(),
  primary key (pedido, total)
);
create index if not exists vd_pedidos_itens_data on vd_pedidos_itens (data);

-- Registro de cada coleta do robô.
create table if not exists vd_coletas (
  id bigint generated always as identity primary key,
  inicio timestamptz not null default now(),
  fim timestamptz,
  ok boolean,
  origem text not null default '',
  resumo jsonb,
  erro text
);

-- Linha do faturado somada por mês, vendedora e categoria (Parcial e cabeçalho do Painel).
create or replace view vd_faturado_mes with (security_invoker = true) as
  select to_char(data, 'YYYY-MM') as mes, vendedora, categoria, sum(venda) as venda, sum(custo) as custo, max(data) as ate
  from vd_faturado group by 1, 2, 3;

-- ---------------------------------------------------------------- RLS
alter table vd_equipes enable row level security;
alter table vd_chamex enable row level security;
alter table vd_metas enable row level security;
alter table vd_metas_markup enable row level security;
alter table vd_calendario enable row level security;
alter table vd_faturado enable row level security;
alter table vd_cliente_mes enable row level security;
alter table vd_clientes enable row level security;
alter table vd_vendedores enable row level security;
alter table vd_pedidos_itens enable row level security;
alter table vd_coletas enable row level security;

-- Referência: todo mundo do Vendas lê (nomes de equipe e metas aparecem nas telas); grava admin (operador: metas).
drop policy if exists leitura on vd_equipes;
drop policy if exists leitura on vd_chamex;
drop policy if exists leitura on vd_metas;
drop policy if exists leitura on vd_metas_markup;
drop policy if exists leitura on vd_calendario;
create policy leitura on vd_equipes for select using (papel_vendas_atual() is not null);
create policy leitura on vd_chamex for select using (papel_vendas_atual() is not null);
create policy leitura on vd_metas for select using (papel_vendas_atual() is not null);
create policy leitura on vd_metas_markup for select using (papel_vendas_atual() is not null);
create policy leitura on vd_calendario for select using (papel_vendas_atual() is not null);

drop policy if exists escrita on vd_equipes;
drop policy if exists escrita on vd_chamex;
drop policy if exists escrita on vd_metas;
drop policy if exists escrita on vd_metas_markup;
drop policy if exists escrita on vd_calendario;
create policy escrita on vd_equipes for all using (papel_vendas_atual() = 'admin') with check (papel_vendas_atual() = 'admin');
create policy escrita on vd_chamex for all using (papel_vendas_atual() = 'admin') with check (papel_vendas_atual() = 'admin');
create policy escrita on vd_metas for all using (papel_vendas_atual() in ('admin', 'operador')) with check (papel_vendas_atual() in ('admin', 'operador'));
create policy escrita on vd_metas_markup for all using (papel_vendas_atual() in ('admin', 'operador')) with check (papel_vendas_atual() in ('admin', 'operador'));
create policy escrita on vd_calendario for all using (papel_vendas_atual() = 'admin') with check (papel_vendas_atual() = 'admin');

-- Dados: só quem vê tudo lê direto; a gravação é do robô e do servidor (chave secreta).
drop policy if exists leitura on vd_faturado;
drop policy if exists leitura on vd_cliente_mes;
drop policy if exists leitura on vd_clientes;
drop policy if exists leitura on vd_pedidos_itens;
drop policy if exists leitura on vd_coletas;
create policy leitura on vd_faturado for select using (vd_ve_tudo());
create policy leitura on vd_cliente_mes for select using (vd_ve_tudo());
create policy leitura on vd_clientes for select using (vd_ve_tudo());
drop policy if exists leitura on vd_vendedores;
create policy leitura on vd_vendedores for select using (papel_vendas_atual() is not null);
create policy leitura on vd_pedidos_itens for select using (vd_ve_tudo());
create policy leitura on vd_coletas for select using (papel_vendas_atual() is not null);

-- ---------------------------------------------------------------- funções do robô
-- Regrava o histórico mensal (vd_cliente_mes) de um mês a partir do detalhe (vd_faturado).
create or replace function vd_recalcular_cliente_mes(p_mes text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from vd_cliente_mes where mes = p_mes;
  insert into vd_cliente_mes (mes, vendedora, cli_cod, categoria, venda)
    select p_mes, vendedora, cli_cod, categoria, sum(venda)
    from vd_faturado where to_char(data, 'YYYY-MM') = p_mes
    group by vendedora, cli_cod, categoria;
  get diagnostics n = row_count;
  return n;
end $$;

-- Detalhe só dos meses recentes: apaga notas de antes do mês (atual - p_meses). O histórico mensal fica.
create or replace function vd_compactar(p_hoje date, p_meses int default 2) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from vd_faturado where data < (date_trunc('month', p_hoje) - make_interval(months => p_meses))::date;
  get diagnostics n = row_count;
  delete from vd_pedidos_itens where data < p_hoje - 7;
  return n;
end $$;

revoke all on function vd_recalcular_cliente_mes(text) from public, anon, authenticated;
revoke all on function vd_compactar(date, int) from public, anon, authenticated;

-- ---------------------------------------------------------------- leitura das telas
-- Base do mês numa chamada só (o servidor chama com a chave secreta, depois de conferir a visão da pessoa):
--   f   faturado por vendedora × categoria (venda, custo, notas com venda); fh = o mesmo só antes de hoje (Parcial)
--   c   venda por vendedora × cliente × categoria no mês
--   h   último mês com compra (antes do mês) por cliente × categoria, e 'T' = qualquer categoria
--   o   último dia com notas antes de hoje: venda e custo por vendedora × categoria, e a positivação do dia
--   cart carteira (status 0 a 3), dias (calendário do mês), ate (última nota), desde (início do histórico)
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
    'ate', (select max(data) from vd_faturado where data >= ini and data < fim),
    'ontem', d_ontem,
    'desde', (select min(mes) from vd_cliente_mes),
    'f', coalesce((select jsonb_agg(jsonb_build_array(vendedora, categoria, venda, custo, notas)) from (
            select vendedora, categoria, round(sum(venda), 2) venda, round(sum(custo), 2) custo,
                   count(distinct nota) filter (where venda > 0) notas
            from vd_faturado where data >= ini and data < fim group by 1, 2) x), '[]'),
    'fh', coalesce((select jsonb_agg(jsonb_build_array(vendedora, categoria, venda)) from (
            select vendedora, categoria, round(sum(venda), 2) venda
            from vd_faturado where data >= ini and data < fim and data < p_hoje group by 1, 2) x), '[]'),
    'c', coalesce((select jsonb_agg(jsonb_build_array(vendedora, cli_cod, categoria, venda)) from (
            select vendedora, cli_cod, categoria, round(sum(venda), 2) venda
            from vd_faturado where data >= ini and data < fim group by 1, 2, 3) x), '[]'),
    'cli', coalesce((select jsonb_agg(jsonb_build_array(cli_cod, cliente)) from (
            select cli_cod, max(cliente) cliente from vd_faturado where data >= ini and data < fim group by 1) x), '[]'),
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

-- Meses com faturado guardado (seletor de mês do Painel).
create or replace function vd_meses() returns setof text
language sql stable security definer set search_path = public as $$
  select distinct to_char(data, 'YYYY-MM') from vd_faturado order by 1 desc
$$;
revoke all on function vd_meses() from public, anon, authenticated;
