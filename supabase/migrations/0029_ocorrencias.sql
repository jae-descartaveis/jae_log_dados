-- Ocorrências (pedido de 01/12/2026): aba OCORRENCIAS da planilha Google do SAC, uma linha por PRODUTO com
-- problema numa NF (entrega parcial, pedido em desacordo, inversão de produto, vale comercial etc.).
-- Base da nova EFICIÊNCIA das rotas no dashboard: (realizadas − NFs com ocorrência) ÷ pedidos, ligada pelo romaneio do Fusion.
-- O indicador antigo (realizadas ÷ pedidos) passou a se chamar "Pontualidade & Entrega".

alter type origem_carga add value if not exists 'planilha_ocorrencias';

create table ocorrencias (
  data            date not null,            -- data da ocorrência (2ª coluna da aba)
  nf              text not null,            -- NOTA FISCAL
  n               int  not null,            -- 1, 2... uma linha por produto da mesma NF no mesmo dia
  cliente_codigo  text,
  cliente         text,
  motivo          text,
  produto         text,
  codigo_produto  text,
  quantidade      numeric(12,3),
  valor_total     numeric(12,2),
  setor           text,                     -- LOGÍSTICA / COMERCIAL
  conclusao       text,                     -- VALE / DEV PARCIAL
  causador        text,
  placa           text,
  status_sac      text,
  -- Romaneio do Fusion em que a NF saiu (tabela pedidos, pela NF, data mais próxima). null = não achado.
  data_romaneio   date,
  id_carga        text,
  importacao_id   bigint references importacoes(id),
  atualizado_em   timestamptz not null default now(),
  primary key (data, nf, n)
);
create index on ocorrencias (data_romaneio, id_carga);

alter table ocorrencias enable row level security;
create policy leitura on ocorrencias for select using (papel_atual() is not null);
create policy escrita on ocorrencias for all using (papel_atual() in ('admin','operador')) with check (papel_atual() in ('admin','operador'));
