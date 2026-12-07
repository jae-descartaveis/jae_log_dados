-- Devoluções (07/12/2026): "subida" e "descida". A subida é a devolução registrada (vai para revisão, já existe);
-- a descida é o PDF revisado que volta, anexado e associado a uma devolução que subiu.
-- O arquivo fica no Storage (bucket privado "devolucoes", só PDF, até 20 MB); aqui fica o registro de quem anexou.
-- Sem políticas em storage.objects: só o servidor (chave secreta) grava e gera links temporários para abrir.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('devolucoes', 'devolucoes', false, 20971520, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists ag_devolucoes_retornos (
  id bigint generated always as identity primary key,
  devolucao_id bigint not null references ag_devolucoes(id) on delete cascade,
  caminho text not null unique,
  nome_arquivo text not null,
  tamanho bigint not null check (tamanho > 0),
  observacao text not null default '',
  enviado_em timestamptz not null default now(),
  enviado_por uuid references auth.users(id) on delete set null,
  usuario_nome text not null default ''
);
create index if not exists ag_devolucoes_retornos_devolucao on ag_devolucoes_retornos (devolucao_id);

alter table ag_devolucoes_retornos enable row level security;
drop policy if exists leitura on ag_devolucoes_retornos;
create policy leitura on ag_devolucoes_retornos for select using (papel_agendamento_atual() in ('operador', 'admin'));
