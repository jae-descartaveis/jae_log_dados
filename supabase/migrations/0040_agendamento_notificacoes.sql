-- Notificações do Agendamento (07/12/2026): sino na barra superior. Uma linha por pessoa notificada.
-- Primeiro uso: devolução marcada como Liberado avisa os operadores do Agendamento.
-- Gravação só pelo servidor (chave secreta); cada um lê só as próprias.
create table if not exists ag_notificacoes (
  id bigint generated always as identity primary key,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null,
  titulo text not null,
  texto text not null default '',
  link text,
  criado_em timestamptz not null default now(),
  lida_em timestamptz
);
create index if not exists ag_notificacoes_usuario on ag_notificacoes (usuario_id, criado_em desc);

alter table ag_notificacoes enable row level security;
drop policy if exists leitura on ag_notificacoes;
create policy leitura on ag_notificacoes for select using (usuario_id = auth.uid());
