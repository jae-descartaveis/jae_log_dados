-- Transportadoras (10/12/2026): veículo, transportadora e equipe de cada romaneio do Fusion, e o
-- CUSTO / FRETE congelado na primeira leitura.
--
-- Por quê: o Fusion gera o romaneio com o valor certo (ex.: 495, padrão), mas quando o romaneio é
-- fechado, à noite, ele soma sozinho o valor de um ajudante (140, 160 ou 170) mesmo quando o ajudante
-- não é da transportadora. O valor certo é o da primeira leitura: custos_romaneio.custo passa a ser
-- esse valor e NUNCA é sobrescrito; as leituras seguintes ficam só no histórico (conferência).

-- 1. Custo congelado: o que o Fusion mostra hoje fica ao lado, só para conferência.
alter table custos_romaneio
  add column lido_em        timestamptz,           -- quando o valor congelado foi lido
  add column custo_ultimo   numeric(12,2),         -- última leitura do Fusion (pode estar alterada)
  add column ultimo_lido_em timestamptz;

comment on column custos_romaneio.custo is 'CUSTO / FRETE da PRIMEIRA leitura do romaneio (congelado; o Fusion altera depois do fechamento).';

-- 2. Histórico: cada leitura com valor diferente da anterior.
create table custos_romaneio_leituras (
  id             bigint generated always as identity primary key,
  data           date not null,
  id_carga       text not null,
  custo          numeric(12,2) not null,
  lido_em        timestamptz not null,
  importacao_id  bigint references importacoes(id)
);
create index on custos_romaneio_leituras (data, id_carga);

-- 3. Cabeçalho do romaneio: veículo, transportadora e equipe (nomes sempre como estão no romaneio).
create table romaneios_fusion (
  data               date not null,          -- data da OPERAÇÃO (a da planilha diária)
  id_carga           text not null,          -- romaneio do Fusion = ID de carga
  veiculo_descricao  text,                   -- "Descrição Veículo" como está (ex.: "QOX7E93 DAVI IVECO [BARRETO]")
  placa              text,
  tipo_veiculo       text,                   -- "Tipo do Veículo" (BONGO, VAN, CAMINHAO 3/4...)
  transportadora     text,                   -- entre [ ] ou ( ) na descrição; null = veículo da JAE
  transportadora_sem_colchete boolean not null default false, -- achada sem [ ]/( ) (ex.: "PEY1F60 GALDENCIO"): conferir
  campos_equipe      jsonb not null default '{}',  -- textos brutos: {"motorista": "...", "ajudante1": "...", ...}
  -- [{campo, nome, prefixo, funcao: motorista|ajudante|generico, transportadora, da_transportadora}]
  equipe             jsonb not null default '[]',
  ajudantes          int not null default 0,       -- ajudantes (pessoas) no romaneio
  ajudantes_da_transportadora int not null default 0,
  importacao_id      bigint references importacoes(id),
  atualizado_em      timestamptz not null default now(),
  primary key (data, id_carga)
);
create index on romaneios_fusion (transportadora, data);

alter table custos_romaneio_leituras enable row level security;
create policy leitura on custos_romaneio_leituras for select using (papel_atual() is not null);
create policy escrita on custos_romaneio_leituras for all using (papel_atual() in ('admin','operador')) with check (papel_atual() in ('admin','operador'));
alter table romaneios_fusion enable row level security;
create policy leitura on romaneios_fusion for select using (papel_atual() is not null);
create policy escrita on romaneios_fusion for all using (papel_atual() in ('admin','operador')) with check (papel_atual() in ('admin','operador'));

-- 4. Quando foi lido o valor de hoje: a importação que gravou a linha. Vale para quem nunca mudou;
--    quem mudou perde essa hora abaixo (a primeira leitura não ficou registrada).
update custos_romaneio c set lido_em = i.criado_em
from importacoes i where i.id = c.importacao_id;
update custos_romaneio set lido_em = atualizado_em where lido_em is null;
update custos_romaneio set custo_ultimo = custo, ultimo_lido_em = atualizado_em;

-- 5. Recupera o passado pelo antes/depois das importações do Fusion: o valor congelado é o "antes" da
--    PRIMEIRA alteração registrada; o atual vira custo_ultimo. Romaneio que nunca mudou fica como está.
with alt as (
  select i.id as importacao_id, i.criado_em,
         split_part(a->>'chave', ' | ', 1)::date as data,
         split_part(a->>'chave', ' | ', 2) as id_carga,
         (a->'campos'->0->>'antes')::numeric as antes,
         (a->'campos'->0->>'depois')::numeric as depois,
         x.ord
  from importacoes i
  cross join lateral jsonb_array_elements(i.alteracoes) with ordinality as x(a, ord)
  where i.origem = 'fusion_dms' and a->>'tabela' = 'custos_romaneio'
)
insert into custos_romaneio_leituras (data, id_carga, custo, lido_em, importacao_id)
select data, id_carga, depois, criado_em, importacao_id from alt;

with alt as (
  select i.id, i.criado_em,
         split_part(a->>'chave', ' | ', 1)::date as data,
         split_part(a->>'chave', ' | ', 2) as id_carga,
         (a->'campos'->0->>'antes')::numeric as antes
  from importacoes i
  cross join lateral jsonb_array_elements(i.alteracoes) as x(a)
  where i.origem = 'fusion_dms' and a->>'tabela' = 'custos_romaneio'
),
primeira as (
  select distinct on (data, id_carga) data, id_carga, antes
  from alt order by data, id_carga, criado_em, id
)
update custos_romaneio c
set custo = p.antes, lido_em = null
from primeira p
where c.data = p.data and c.id_carga = p.id_carga;
