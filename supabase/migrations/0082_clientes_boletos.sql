-- Cadastro de Clientes: aba Boletos (18/12/2026). Cadastro e Consulta (não vendedor) consultam os títulos em aberto
-- do cliente no SIG e mandam por e-mail os vencidos e o lembrete dos que vencem nos próximos dias.
-- Os títulos vêm do SIG na hora (API, rota documentos a receber); aqui fica só o registro de cada envio.
create table public.cli_boleto_envios (
  id bigint generated always as identity primary key,
  cliente_sig integer not null,
  razao text not null default '',
  email text not null default '',
  titulos jsonb not null default '[]',
  total numeric not null default 0,
  situacao text not null default 'enviado' check (situacao in ('enviado', 'erro')),
  erro text not null default '',
  enviado_por uuid references public.perfis (id),
  enviado_em timestamptz not null default now()
);
create index cli_boleto_envios_cliente on public.cli_boleto_envios (cliente_sig, enviado_em desc);
alter table public.cli_boleto_envios enable row level security;
create policy cli_boleto_envios_ler on public.cli_boleto_envios for select using (public.cli_meu_perfil() in ('cadastro', 'consulta'));
grant select on public.cli_boleto_envios to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant all on public.cli_boleto_envios to service_role';
  end if;
end $$;

insert into public.cli_config (chave, valor, explicacao) values
  ('boletos_dias_lembrete', '5', 'Aba Boletos: lembra os títulos que vencem nos próximos N dias, junto com os vencidos.')
on conflict (chave) do nothing;

-- Lista do dia guardada (a leitura de todos os boletos em aberto no SIG leva tempo): a rotina das 06:40 (Brasília) e o
-- botão "Atualizar agora" regravam; a tela abre na hora com a última lista.
create table public.cli_boleto_carteira (
  id integer primary key default 1 check (id = 1),
  dias integer not null,
  gerado_em timestamptz not null default now(),
  clientes jsonb not null default '[]'
);
alter table public.cli_boleto_carteira enable row level security;
create policy cli_boleto_carteira_ler on public.cli_boleto_carteira for select using (public.cli_meu_perfil() in ('cadastro', 'consulta'));
grant select on public.cli_boleto_carteira to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant all on public.cli_boleto_carteira to service_role';
  end if;
end $$;
