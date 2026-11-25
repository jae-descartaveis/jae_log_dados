-- Auditoria de relatórios PDF gerados (docs/monitoramento/RELATORIOS_PDF.md §5).
-- Guarda quem gerou e com qual configuração (filtros + blocos); o PDF não é armazenado.

create table relatorios_gerados (
  id            bigint generated always as identity primary key,
  usuario_id    uuid not null references auth.users(id),
  configuracao  jsonb not null,
  criado_em     timestamptz not null default now()
);
create index on relatorios_gerados (criado_em desc);

alter table relatorios_gerados enable row level security;

create policy insere_proprio on relatorios_gerados
  for insert with check (usuario_id = auth.uid() and papel_atual() is not null);

create policy leitura on relatorios_gerados
  for select using (usuario_id = auth.uid() or papel_atual() = 'admin');
