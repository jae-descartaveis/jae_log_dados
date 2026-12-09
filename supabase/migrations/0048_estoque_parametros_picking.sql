-- Estoque (09/12/2026): parâmetros do Alerta de saldo do picking.
--  - est_parametros (uma linha): dias de estoque no picking por curva ABC (capacidade de referência = média diária ×
--    dias da curva) e as faixas do alerta (abaixo de X% e de Y% da capacidade). Valores iniciais: aba Apoio da planilha
--    do GP 85 (A 5, B 12, C 20) e as faixas pedidas pelo setor (75% e 50%).
--  - est_capacidade_picking: capacidade definida à mão para um produto (quantidade no picking); quando existe, vale no
--    lugar do cálculo pela curva.
-- Leitura para quem tem papel no Estoque; gravação só pelo servidor (chave secreta), depois de conferir o papel
-- (operador ou administrador).

create table est_parametros (
  id              int primary key default 1 check (id = 1),
  dias_a          numeric not null default 5 check (dias_a > 0),
  dias_b          numeric not null default 12 check (dias_b > 0),
  dias_c          numeric not null default 20 check (dias_c > 0),
  faixa_alerta    numeric not null default 75 check (faixa_alerta > 0 and faixa_alerta <= 100),
  faixa_critica   numeric not null default 50 check (faixa_critica > 0 and faixa_critica <= 100),
  atualizado_em   timestamptz not null default now(),
  usuario_nome    text not null default '',
  check (faixa_critica < faixa_alerta)
);
insert into est_parametros (id) values (1);

create table est_capacidade_picking (
  codigo          text primary key check (codigo ~ '^\d{6}-\d$'),
  capacidade      numeric not null check (capacidade > 0),
  atualizado_em   timestamptz not null default now(),
  usuario_nome    text not null default ''
);

alter table est_parametros enable row level security;
alter table est_capacidade_picking enable row level security;
create policy leitura on est_parametros for select using (papel_estoque_atual() is not null);
create policy leitura on est_capacidade_picking for select using (papel_estoque_atual() is not null);
