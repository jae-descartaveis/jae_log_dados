-- Cadastro de colaboradores com o vínculo (próprio × externo).
-- Preparado em 17/11/2026 para o comparativo da aba Equipe; a informação ainda não existe.
-- nome = como aparece no sistema, com a transportadora entre parênteses (ex.: "MAURICIO (MARCONI)").

create table colaboradores (
  nome      text not null,
  funcao    text not null check (funcao in ('motorista', 'ajudante')),
  vinculo   text not null check (vinculo in ('proprio', 'externo')),
  ativo     boolean not null default true,
  atualizado_em timestamptz not null default now(),
  primary key (nome, funcao)
);

alter table colaboradores enable row level security;
create policy leitura on colaboradores for select using (papel_atual() is not null);
create policy admin on colaboradores for all using (papel_atual() = 'admin') with check (papel_atual() = 'admin');
