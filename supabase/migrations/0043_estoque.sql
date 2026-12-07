-- Módulo Estoque (07/12/2026): quarto sistema do portal. Primeira tela: Picking (endereçamento de picking dos
-- galpões GP 85, GP 101 e GP 661), que substitui a aba PICKING das planilhas "GP xx Armazenagem & Endereçamento".
-- Mesmo modelo dos outros sistemas: papel por sistema em perfis (null = sem acesso). Só quem administra usuários
-- ganha acesso já; o resto é liberado na tela Usuários.

alter table perfis add column if not exists papel_estoque papel_usuario;  -- null = sem acesso ao Estoque
update perfis set papel_estoque = 'admin' where administrador and papel_estoque is null;

create or replace function papel_estoque_atual() returns papel_usuario
language sql stable security definer set search_path = public as $$
  select papel_estoque from perfis where id = auth.uid() and ativo
$$;

-- Uma linha por posição de picking. Endereço = galpão . rua . prédio . nível . apartamento.
-- codigo null = posição disponível. Descrição, estoque e último recebimento NÃO ficam aqui: vêm do SIG2000
-- (na tela, das tabelas cp_ que a coleta do Compras atualiza 2 vezes ao dia; ao digitar o código, direto do SIG).
create table if not exists est_picking (
  id               bigint generated always as identity primary key,
  galpao           smallint not null check (galpao in (85, 101, 661)),
  rua              smallint not null check (rua >= 0),
  predio           smallint not null check (predio >= 0),
  nivel            smallint not null check (nivel >= 0),
  apto             smallint not null check (apto >= 0),
  codigo           text check (codigo ~ '^\d{6}-\d$'),
  atualizado_em    timestamptz not null default now(),
  atualizado_por   uuid references auth.users(id) on delete set null,
  usuario_nome     text not null default ''
);
create index if not exists est_picking_endereco on est_picking (galpao, rua, predio, nivel, apto);
create index if not exists est_picking_codigo on est_picking (codigo);

-- Registro de cada carga da planilha (a importação troca todas as posições do galpão).
create table if not exists est_importacoes (
  id         bigint generated always as identity primary key,
  em         timestamptz not null default now(),
  galpao     smallint not null,
  arquivo    text not null default '',
  posicoes   int not null default 0,
  avisos     jsonb not null default '[]',
  usuario    text not null default ''
);

alter table est_picking enable row level security;
alter table est_importacoes enable row level security;
drop policy if exists leitura on est_picking;
drop policy if exists leitura on est_importacoes;
create policy leitura on est_picking for select using (papel_estoque_atual() is not null);
create policy leitura on est_importacoes for select using (papel_estoque_atual() is not null);
