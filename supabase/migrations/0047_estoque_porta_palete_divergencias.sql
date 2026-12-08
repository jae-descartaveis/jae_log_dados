-- Estoque (08/12/2026). A base consolidada é a planilha do galpão; o WMS é comparado com ela.

-- Aba PORTA PALETE da planilha (hoje só a do GP 85), importada junto com o Picking. Usada no Mapa de pallets.
create table est_porta_palete (
  id bigint generated always as identity primary key,
  galpao smallint not null check (galpao in (85, 101, 661)),
  rua smallint not null,
  predio smallint not null,
  nivel smallint not null,
  apto smallint not null,
  codigo text check (codigo is null or codigo ~ '^\d{6}-\d$'),
  status text,
  lastro numeric,
  altura numeric,
  plt numeric,
  atualizado_em timestamptz not null default now(),
  usuario_nome text
);
create index est_porta_palete_endereco on est_porta_palete (galpao, rua, predio, nivel, apto);

-- Cada clique em "Comparar com o WMS" (a comparação só roda quando alguém pede).
create table est_comparacoes (
  id bigint generated always as identity primary key,
  galpao smallint not null check (galpao in (85, 101, 661)),
  em timestamptz not null default now(),
  por text,
  resumo jsonb not null
);
create index est_comparacoes_galpao on est_comparacoes (galpao, em desc);

-- Divergências entre o Picking (planilha) e o WMS. situacao: aberta (falta decidir), planilha (a planilha está certa:
-- corrigir no WMS), wms (o WMS estava certo: o Picking foi corrigido), resolvida (sumiu numa comparação seguinte ou foi
-- corrigida no WMS pelo sistema: endereço criado com "Criar no WMS").
create table est_divergencias (
  id bigint generated always as identity primary key,
  galpao smallint not null check (galpao in (85, 101, 661)),
  comparacao_id bigint references est_comparacoes (id) on delete set null,
  tipo text not null check (tipo in ('nao_existe', 'produto_diferente', 'disponivel_ocupado', 'sem_saldo', 'so_wms')),
  rua smallint not null,
  predio smallint not null,
  nivel smallint not null,
  apto smallint not null,
  picking_id bigint,
  planilha_codigo text,
  wms jsonb not null default '[]',
  assinatura text not null,
  situacao text not null default 'aberta' check (situacao in ('aberta', 'planilha', 'wms', 'resolvida')),
  criado_em timestamptz not null default now(),
  visto_em timestamptz not null default now(),
  decidido_em timestamptz,
  decidido_por text,
  wms_escolhido text,
  -- O que foi feito: 'criado_wms' = endereço criado no cadastro do WMS pelo botão "Criar no WMS".
  acao text
);
create index est_divergencias_galpao on est_divergencias (galpao, situacao);
create index est_divergencias_assinatura on est_divergencias (galpao, assinatura);

alter table est_porta_palete enable row level security;
alter table est_comparacoes enable row level security;
alter table est_divergencias enable row level security;
create policy leitura on est_porta_palete for select using (papel_estoque_atual() is not null);
create policy leitura on est_comparacoes for select using (papel_estoque_atual() is not null);
create policy leitura on est_divergencias for select using (papel_estoque_atual() is not null);
