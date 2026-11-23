-- Vales (itens 47 e 54, decisão de 23/11/2026): planilha Google "VALES (ACOMPANHAMENTO)", uma aba por dia.
-- Vale = documento com código próprio, gerado quando há problema na entrega original, para resolver com
-- reposição, coleta ou troca de item. Sai junto com a rota do dia, além dos pedidos normais.
-- Objetivo: controlar o desempenho das rotas que levam muitos vales (trabalho que não aparece nos pedidos).

alter type origem_carga add value if not exists 'planilha_vales';

create table vales (
  data           date not null,            -- dia da aba
  codigo         text not null,            -- CÓDIGO do vale ('SEM CÓDIGO' quando vazio)
  n              int  not null,            -- 1, 2... quando o mesmo código aparece mais de uma vez no dia
  seq            int,                      -- nº da linha na aba (coluna SEQ/QTD)
  motorista      text,
  placa          text,
  ajudante       text,
  cliente        text,
  rota           text,
  status         text,                     -- SIM (realizado), NÃO, ou null (sem retorno ainda)
  motivo         text,                     -- MOTIVO POR NÃO TER REALIZADO
  tratativa      text,
  id_carga       text,                     -- operação do dia pela placa (null = sem operação com essa placa)
  importacao_id  bigint references importacoes(id),
  atualizado_em  timestamptz not null default now(),
  primary key (data, codigo, n)
);
create index on vales (data, id_carga);

alter table vales enable row level security;
create policy leitura on vales for select using (papel_atual() is not null);
create policy escrita on vales for all using (papel_atual() in ('admin','operador')) with check (papel_atual() in ('admin','operador'));
