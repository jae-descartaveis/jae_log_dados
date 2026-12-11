-- Transportadoras (11/12/2026): tabela de valores para CALCULAR o custo de cada romaneio, em vez de
-- depender do momento em que o Fusion mostra o valor (ele muda sozinho depois do fechamento, nos dois
-- sentidos). Regra passada pelo usuário em 11/12/2026 (docs/monitoramento/TRANSPORTADORAS.md):
--   custo = valor base do veículo (495 bongo/van, 340 fiorino, outros para carros menores)
--         + km excedente (R$ 2,00 por km acima de 100 km, para quem cobra; A CONFIRMAR)
--         + ajudantes da transportadora x valor da transportadora (140 Noronha, 170 Galdencio,
--           160 Deivid/Arlindo/Marconi/Marcelo)
--   e, à parte, 130 por ajudante da CONECTA.
-- Rota longa com valor fechado (Lagos 1.430, Resende 1.540...) e veículo sem valor base (caminhão,
-- toco) usam o frete do Fusion (primeira leitura) e ficam marcados para conferência.

-- 1. Km e destino do romaneio (lidos do cabeçalho do Fusion a partir de 11/12/2026; o passado entra
--    pelo `npm run fusion -- --completar`).
alter table romaneios_fusion
  add column km      numeric(10,4),   -- "418 KM 6033 m" = 418,6033
  add column destino text;

-- 2. Transportadoras e o valor por ajudante delas.
create table transportadoras (
  nome           text primary key,             -- como aparece entre [ ] no veículo (apelidos ficam no código: JUNIOR = ARLINDO)
  taxa_ajudante  numeric(10,2),                -- por ajudante da transportadora no romaneio; null = sem valor definido
  cobra_km       boolean not null default false, -- soma o km excedente ao valor base
  confirmado     boolean not null default false, -- false = valor ainda a confirmar com a operação
  observacao     text,
  atualizado_em  timestamptz not null default now()
);

-- 3. Valor base por tipo de veículo (como vem no "Tipo do Veículo" do Fusion, sem acento).
create table tarifas_veiculo (
  tipo           text primary key,
  valor_base     numeric(10,2) not null,
  confirmado     boolean not null default false,
  observacao     text,
  atualizado_em  timestamptz not null default now()
);

-- 4. Parâmetros gerais (uma linha só).
create table parametros_frete (
  id                       int primary key default 1 check (id = 1),
  km_franquia              numeric(10,2) not null default 100,   -- km incluídos no valor base
  valor_km                 numeric(10,2) not null default 2,     -- por km acima da franquia
  km_confirmado            boolean not null default false,
  valor_ajudante_conecta   numeric(10,2) not null default 130,
  atualizado_em            timestamptz not null default now()
);

insert into transportadoras (nome, taxa_ajudante, cobra_km, confirmado, observacao) values
  ('GALDENCIO', 170, false, true,  'Nos dados de 01-10/12 não cobrou km excedente (romaneios de 105 a 145 km ficaram em 495).'),
  ('NORONHA',   140, true,  true,  null),
  ('ARLINDO',   160, true,  true,  'JUNIOR é a mesma transportadora (11/12/2026).'),
  ('MARCONI',   160, true,  true,  null),
  ('MARCELO',   160, true,  true,  null),
  ('DEIVID',    160, true,  true,  null),
  ('BARRETO',   160, true,  false, 'A confirmar: se é do Deivid e se usa 160 (nos dados soma 160).'),
  ('OMEGA',     null, false, false, 'A confirmar: valor por ajudante. Nos dados não cobrou km excedente.'),
  ('SR.PAULO',  null, false, false, 'A confirmar: valor por ajudante.'),
  ('WEMERSON',  null, false, false, 'A confirmar: valor por ajudante (Kombi).');

insert into tarifas_veiculo (tipo, valor_base, confirmado, observacao) values
  ('BONGO',    495, true,  null),
  ('VAN',      495, true,  null),
  ('SPRINTER', 495, true,  null),
  ('FIORINO',  340, true,  'Confirmado em 11/12/2026 (a primeira leitura de 495 estava errada).'),
  ('KOMBI',    255, false, 'A confirmar: valor visto nos romaneios do Wemerson.');

insert into parametros_frete (id) values (1);

alter table transportadoras  enable row level security;
alter table tarifas_veiculo  enable row level security;
alter table parametros_frete enable row level security;
create policy leitura on transportadoras  for select using (papel_atual() is not null);
create policy escrita on transportadoras  for all using (papel_atual() = 'admin') with check (papel_atual() = 'admin');
create policy leitura on tarifas_veiculo  for select using (papel_atual() is not null);
create policy escrita on tarifas_veiculo  for all using (papel_atual() = 'admin') with check (papel_atual() = 'admin');
create policy leitura on parametros_frete for select using (papel_atual() is not null);
create policy escrita on parametros_frete for all using (papel_atual() = 'admin') with check (papel_atual() = 'admin');
