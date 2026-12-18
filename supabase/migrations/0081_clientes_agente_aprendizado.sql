-- Agente de crédito: aprendizado contínuo (18/12/2026). Rotina diária (/api/clientes/agente-aprendizado, vercel.json)
-- 1) importa para cli_credito_historico os clientes novos do SIG (condição dada + Receita) e
-- 2) depois de 35 dias do cadastro, grava como cada cliente está pagando (atualizado a cada 30 dias).
-- Assim a memória do agente passa a mostrar, para clientes parecidos, não só o limite dado mas quem atrasou.
alter table public.cli_credito_historico
  add column titulos_vencidos_qtd integer,
  add column valor_vencido numeric,
  add column maior_atraso_dias integer,
  add column pago_em_dia_pct integer,
  add column faturado_12m numeric,
  add column comportamento_em timestamptz;
