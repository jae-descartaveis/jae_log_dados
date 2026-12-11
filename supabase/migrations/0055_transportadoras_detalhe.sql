-- Transportadoras: dados do relatório "Apuração de Frete" e compilação dos romaneios antigos (11/12/2026).
-- docs/monitoramento/TRANSPORTADORAS.md
--
-- 1. Campos do cabeçalho do Fusion que o relatório padrão (PDF "Relatório Apuração de Frete -
--    Transportadora") usa: Carga ERP, peso, valor da carga e quantidade de entregas. Placa e km já existiam.
alter table romaneios_fusion
  add column carga_erp     text,           -- "Romaneio ERP: (Carga ERP: 1694939)"
  add column peso          numeric(12,2),  -- "Peso Entregas: 565,73 Kg"
  add column valor_carga   numeric(14,2),  -- "Valores da Carga: R$ 13.743,02"
  add column qtd_entregas  int;            -- "18 Entregas"

-- 2. Compilação: depois de parametros_frete.dias_detalhe dias (padrão 60, como no Compras) o romaneio guarda
--    só o resultado (partes do valor) e o texto bruto da equipe e o histórico de leituras saem do banco.
alter table romaneios_fusion
  add column compilado_em        timestamptz,   -- null = ainda com o texto bruto (recalcula a cada consulta)
  add column preco_padrao        boolean,       -- a tabela explicou o valor
  add column custo_base          numeric(12,2),
  add column custo_km_extra      numeric(12,2),
  add column ajudantes_cobrados  int,
  add column valor_ajudantes     numeric(12,2),
  add column valor_conecta       numeric(12,2),
  add column ajudantes_nomes     text;          -- "NOME (transportadora), NOME (conecta)": só para leitura

alter table parametros_frete
  add column dias_detalhe int not null default 60 check (dias_detalhe >= 7);

comment on column parametros_frete.dias_detalhe is
  'Dias com o detalhe bruto do romaneio (equipe como está no Fusion e leituras do custo). Depois disso o romaneio é compilado.';
