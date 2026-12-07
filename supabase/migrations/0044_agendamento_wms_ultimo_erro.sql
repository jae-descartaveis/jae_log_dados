-- WMS (07/12/2026): o robô falhou às 09:26 e 14:26 e a mensagem se perdeu, porque a execução seguinte (com sucesso)
-- sobrescreve a coluna "erro". Estas colunas guardam o último erro do dia e só mudam quando há outro erro.
alter table ag_wms_sincronizacao add column if not exists ultimo_erro text;
alter table ag_wms_sincronizacao add column if not exists ultimo_erro_em timestamptz;
