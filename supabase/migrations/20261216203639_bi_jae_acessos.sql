-- Copia do historico do Supabase: migracao do BI Vendas aplicada direto no banco em 16/12/2026 (ja esta no ar).

create table if not exists bi.acessos (email text primary key, nome text, ativo boolean not null default true, criado_em timestamptz default now());
create table if not exists bi.acessos_log (id bigserial primary key, email text, quando timestamptz default now(), resultado text);
alter table bi.acessos enable row level security;
alter table bi.acessos_log enable row level security;
