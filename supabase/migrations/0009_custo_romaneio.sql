-- Custo de cada romaneio, lido do "Relatório Realizado da Carga" do Fusion DMS ("CUSTO / FRETE").
-- Um valor por romaneio (= ID de carga). Base da aba Financeiro (item 73): custo por rota,
-- custo total e valor líquido (valor das NFs − custo − pedágio).

create table custos_romaneio (
  data           date not null,            -- data da OPERAÇÃO (a da planilha diária)
  id_carga       text not null,            -- romaneio do Fusion = ID de carga da planilha
  custo          numeric(12,2) not null,   -- "CUSTO / FRETE" do relatório
  importacao_id  bigint references importacoes(id),
  atualizado_em  timestamptz not null default now(),
  primary key (data, id_carga)
);

alter table custos_romaneio enable row level security;
create policy leitura on custos_romaneio for select using (papel_atual() is not null);
create policy escrita on custos_romaneio for all using (papel_atual() in ('admin','operador')) with check (papel_atual() in ('admin','operador'));
