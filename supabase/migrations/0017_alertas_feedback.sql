-- Feedback dos alertas do feed (aba Alertas, pedido de 24/11/2026): "útil" ou "pouco útil" por tipo de alerta.
-- O placar de cada tipo (úteis − pouco úteis, últimos 180 dias, todos os usuários) decide se o tipo ganha
-- mais destaque, perde destaque ou some do feed. Um voto por usuário, tipo de alerta e período avaliado.

create table alertas_feedback (
  id         bigserial primary key,
  tipo       text not null,                 -- tipo do alerta (ex.: rotasAbaixo, motorista, motivoAlta)
  periodo    text not null,                 -- visão:período em que o alerta foi avaliado (ex.: mes:2026-11)
  usuario    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  util       boolean not null,
  criado_em  timestamptz not null default now(),
  unique (tipo, periodo, usuario)
);
create index on alertas_feedback (criado_em);

alter table alertas_feedback enable row level security;
create policy leitura on alertas_feedback for select using (papel_atual() is not null);
create policy inclui on alertas_feedback for insert with check (usuario = auth.uid() and papel_atual() is not null);
create policy altera on alertas_feedback for update using (usuario = auth.uid()) with check (usuario = auth.uid());
create policy remove on alertas_feedback for delete using (usuario = auth.uid());
