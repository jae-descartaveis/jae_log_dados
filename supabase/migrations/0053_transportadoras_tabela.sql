-- Transportadoras (11/12/2026; docs/monitoramento/TRANSPORTADORAS.md).
--
-- VALE O VALOR DO FUSION ASSIM QUE O ROMANEIO SAI (primeira leitura, custos_romaneio.custo, migração 0050):
-- acontecem situações específicas que nenhuma regra cobre. A tabela abaixo serve para EXPLICAR o valor
-- (frete, km excedente e quantos ajudantes foram cobrados), não para trocá-lo:
--   valor = valor base do veículo (495 bongo/van/sprinter, 340 fiorino)
--         + R$ 2,00 por km acima de 100 km (quem cobra km; Omega e Galdencio não cobram)
--         + ajudantes da transportadora x valor dela (140 Noronha, 170 Galdencio, 160 Barreto/Junior/Marconi/Marcelo)
--   e, à parte, 130 por ajudante da CONECTA.
-- Apelidos ficam no código (regras/transportadora.ts): ARLINDO e SR. PAULO = JUNIOR; DEIVID = BARRETO.

-- 1. Km, destino, início e término do romaneio (cabeçalho do Fusion, a partir de 11/12/2026; o passado
--    entra pelo `npm run fusion -- --completar`). Término = fechamento: 1ª leitura depois dele pode já
--    estar com o valor alterado pelo Fusion.
alter table romaneios_fusion
  add column km           numeric(10,4),   -- "418 KM 6033 m" = 418,6033
  add column destino      text,
  add column data_inicio  timestamptz,
  add column data_termino timestamptz;

-- 2. Transportadoras: valor por ajudante e se cobram km.
create table transportadoras (
  nome           text primary key,               -- nome canônico (ex.: JUNIOR; os apelidos ficam no código)
  taxa_ajudante  numeric(10,2),                  -- por ajudante cobrado; null = não se aplica
  cobra_km       boolean not null default false, -- soma R$ 2,00 por km acima de 100 km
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
  km_confirmado            boolean not null default true,
  valor_ajudante_conecta   numeric(10,2) not null default 130,
  atualizado_em            timestamptz not null default now()
);

insert into transportadoras (nome, taxa_ajudante, cobra_km, confirmado, observacao) values
  ('GALDENCIO', 170,  false, true, 'Não cobra km. Dois ajudantes = cobra duas vezes.'),
  ('NORONHA',   140,  true,  true, null),
  ('JUNIOR',    160,  true,  true, 'Inclui ARLINDO e o SR. PAULO (11/12/2026).'),
  ('MARCONI',   160,  true,  true, null),
  ('MARCELO',   160,  true,  true, null),
  ('BARRETO',   160,  true,  true, 'Barreto é o Deivid (11/12/2026).'),
  ('OMEGA',     null, false, true, 'Na prática não cobra nada além do valor base.'),
  ('WEMERSON',  null, false, true, 'Valor à parte: o que vier no Fusion.');

insert into tarifas_veiculo (tipo, valor_base, confirmado, observacao) values
  ('BONGO',    495, true, null),
  ('VAN',      495, true, null),
  ('SPRINTER', 495, true, null),
  ('FIORINO',  340, true, 'Confirmado em 11/12/2026.');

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
