-- =====================================================================
-- JAE Dados — schema inicial (Supabase / Postgres)
-- Ver docs/monitoramento/REGRAS_DE_NEGOCIO.md para o significado de cada campo.
-- =====================================================================

-- ---------- Perfis e papéis (autenticação via Supabase Auth) ----------
create type papel_usuario as enum ('admin', 'operador', 'leitor');

create table perfis (
  id         uuid primary key references auth.users(id) on delete cascade,
  nome       text not null,
  papel      papel_usuario not null default 'leitor',
  ativo      boolean not null default true,
  criado_em  timestamptz not null default now()
);

create or replace function papel_atual() returns papel_usuario
language sql stable security definer set search_path = public as $$
  select papel from perfis where id = auth.uid() and ativo
$$;

-- ---------- Rastreio de cada carga de dados ----------
create type origem_carga as enum ('upload_xlsx', 'google_sheets');

create table importacoes (
  id             bigint generated always as identity primary key,
  origem         origem_carga not null,
  arquivo_nome   text,                 -- nome do .xlsx ou id/aba da planilha Google
  usuario_id     uuid references auth.users(id),
  linhas_lidas   int not null default 0,
  linhas_novas   int not null default 0,
  linhas_atualizadas int not null default 0,
  linhas_rejeitadas  int not null default 0,
  avisos         jsonb not null default '[]',  -- relatório de validação
  criado_em      timestamptz not null default now()
);

-- ---------- Cadastros ----------
create table motivos (
  id        bigint generated always as identity primary key,
  codigo    int,                        -- ID da aba MOTIVOS RETORNOS (tem duplicado: 29)
  descricao text not null unique,       -- chave real: texto normalizado
  setor     text not null
);

-- Variações de nome de rota -> nome canônico (ex.: "ZONA SUL (LAGOA)" e "ZONA SUL LAGOA")
create table rotas_alias (
  alias     text primary key,
  canonica  text not null
);

-- ---------- Fatos ----------
create table entregas (
  id             bigint generated always as identity primary key,
  data           date not null,
  id_carga       text not null,          -- coluna ID da BASE_DIARIA
  veiculo        text not null,
  motorista      text,
  motorista_empresa text,                -- texto entre parênteses: OMEGA, GALDENCIO...
  ajudante       text,
  ajudante_empresa  text,                -- CONECTA, PRÓPRIO...
  ajudante2      text,
  ajudante2_empresa text,
  rota           text not null,
  pedidos        int not null check (pedidos >= 0),
  realizadas     int not null check (realizadas >= 0),
  cancelamento   int not null default 0,
  reentrega      int not null default 0,
  pendentes      int not null default 0,
  recebido_por   text,                   -- conferente que recebeu o retorno
  status         text not null default 'FINALIZADO',
  eficiencia     numeric generated always as (case when pedidos > 0 then realizadas::numeric / pedidos end) stored,
  importacao_id  bigint references importacoes(id),
  atualizado_em  timestamptz not null default now(),
  unique (data, id_carga)
);
create index on entregas (data);
create index on entregas (rota);

create table devolucoes (
  id             bigint generated always as identity primary key,
  data           date not null,
  nf             text not null,
  valor_nf       numeric(12,2),
  cliente        text,
  rota           text,
  ajudantes      text,
  motorista      text,
  veiculo        text,
  conferente     text,
  motivo         text,
  motivo_codigo  int,
  setor          text,
  rca            text,
  observacao     text,
  tratativa      text check (tratativa in ('CANCELAR', 'REENTREGA')),
  importacao_id  bigint references importacoes(id),
  atualizado_em  timestamptz not null default now(),
  unique (data, nf)                      -- mesma NF pode reaparecer em outro dia (reentrega -> cancelamento)
);
create index on devolucoes (data);

-- ---------- Planilhas Google vinculadas ----------
create table fontes_google (
  id               bigint generated always as identity primary key,
  nome             text not null,
  spreadsheet_id   text not null,
  aba              text not null,
  tipo             text not null check (tipo in ('entregas', 'devolucoes', 'motivos', 'rotas_alias', 'outro')),
  ativo            boolean not null default true,
  ultima_sync_em   timestamptz,
  ultima_sync_status text,
  unique (spreadsheet_id, aba)
);

-- ---------- Row Level Security ----------
alter table perfis        enable row level security;
alter table importacoes   enable row level security;
alter table motivos       enable row level security;
alter table rotas_alias   enable row level security;
alter table entregas      enable row level security;
alter table devolucoes    enable row level security;
alter table fontes_google enable row level security;

-- Leitura: qualquer usuário ativo
create policy leitura on entregas      for select using (papel_atual() is not null);
create policy leitura on devolucoes    for select using (papel_atual() is not null);
create policy leitura on motivos       for select using (papel_atual() is not null);
create policy leitura on rotas_alias   for select using (papel_atual() is not null);
create policy leitura on importacoes   for select using (papel_atual() is not null);
create policy proprio_perfil on perfis for select using (id = auth.uid() or papel_atual() = 'admin');

-- Escrita de dados: operador e admin
create policy escrita on entregas    for all using (papel_atual() in ('admin','operador')) with check (papel_atual() in ('admin','operador'));
create policy escrita on devolucoes  for all using (papel_atual() in ('admin','operador')) with check (papel_atual() in ('admin','operador'));
create policy escrita on importacoes for insert with check (papel_atual() in ('admin','operador'));

-- Cadastros, fontes e usuários: só admin
create policy admin on motivos       for all using (papel_atual() = 'admin') with check (papel_atual() = 'admin');
create policy admin on rotas_alias   for all using (papel_atual() = 'admin') with check (papel_atual() = 'admin');
create policy admin on fontes_google for all using (papel_atual() = 'admin') with check (papel_atual() = 'admin');
create policy admin on perfis        for all using (papel_atual() = 'admin') with check (papel_atual() = 'admin');
