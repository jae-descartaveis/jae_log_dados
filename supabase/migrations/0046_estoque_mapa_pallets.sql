-- Estoque (08/12/2026): Mapa de pallets. Cópia da ocupação dos endereços do WMS Nexus (rota nexus/v1/wms_endereco/portal,
-- tipo estoque, armazém 01), lida sob demanda pela tela (botão "Atualizar do WMS" ou ao abrir, se a leitura tem mais de
-- 1 hora). Gravação só pelo servidor (chave secreta).

-- Um registro por produto em endereço (endereço vazio não entra aqui; ele está no resumo do mapa).
create table est_wms_posicoes (
  id bigint generated always as identity primary key,
  galpao smallint not null check (galpao in (85, 101, 661)),
  rua smallint not null,
  predio smallint not null,
  nivel smallint not null,
  apto smallint not null,
  cod_endereco text not null,
  codigo text not null,
  descricao text,
  um text,
  priorizacao text,
  saldo numeric not null default 0,
  empenho numeric not null default 0
);
create index est_wms_posicoes_endereco on est_wms_posicoes (galpao, rua, predio, nivel, apto);
create index est_wms_posicoes_codigo on est_wms_posicoes (galpao, codigo);

-- Resumo de cada galpão na última leitura: indicadores, ruas, estado de cada endereço e produtos com mais saldo.
create table est_wms_mapas (
  galpao smallint primary key check (galpao in (85, 101, 661)),
  lido_em timestamptz not null default now(),
  lido_por text,
  duracao_ms integer,
  resumo jsonb not null
);

alter table est_wms_posicoes enable row level security;
alter table est_wms_mapas enable row level security;
create policy leitura on est_wms_posicoes for select using (papel_estoque_atual() is not null);
create policy leitura on est_wms_mapas for select using (papel_estoque_atual() is not null);
