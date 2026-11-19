-- Custos da equipe na rua (pedágio, estacionamento, abastecimento, descarga, passagem...), lidos da
-- "PLANILHA DE CUSTOS DIARIO" (Google Drive, .xlsx, uma aba por dia DD-MM-AAAA). Item 78.
-- Uma linha por lançamento: a pessoa (ajudante ou motorista) que recebeu o dinheiro, o tipo de custo
-- e os valores. Custo real = UTILIZADO (decisão de 19/11/2026); vazio = ainda não prestou contas.
-- A rota sai da equipe do dia na planilha diária (id_carga), quando o nome casa com uma operação só.

alter type origem_carga add value if not exists 'planilha_custos';

create table custos_equipe (
  data           date not null,            -- dia da aba
  pessoa         text not null,            -- como está na planilha, sem prefixo (MOT., AJU.)
  tipo           text not null,            -- coluna CUSTO: PEDAGIO, ESTACIONAMENTO, ABASTECIMENTO...
  seq            int  not null,            -- 1, 2... quando a mesma pessoa tem o mesmo tipo mais de uma vez no dia
  valor          numeric(12,2),            -- VALOR: entregue à pessoa
  utilizado      numeric(12,2),            -- UTILIZADO: custo real (vazio = ainda não informado)
  troco          numeric(12,2),            -- TROCO
  id_carga       text,                     -- operação do dia (null = sem rota definida)
  ligacao        text not null,            -- como a rota foi achada: nome, nome_parcial, ambiguo, sem_equipe
  importacao_id  bigint references importacoes(id),
  atualizado_em  timestamptz not null default now(),
  primary key (data, pessoa, tipo, seq)
);
create index on custos_equipe (data, id_carga);

alter table custos_equipe enable row level security;
create policy leitura on custos_equipe for select using (papel_atual() is not null);
create policy escrita on custos_equipe for all using (papel_atual() in ('admin','operador')) with check (papel_atual() in ('admin','operador'));
