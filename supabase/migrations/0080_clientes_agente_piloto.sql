-- Agente de crédito: aba Agente (só administrador do portal, 18/12/2026). Piloto com data de início e duração, e
-- faixa de limite em que o agente aprova sozinho (mínimo; o máximo continua em agente_alcada).
-- As telas gravam com a chave do servidor depois de conferir que o usuário é administrador do portal.
insert into public.cli_config (chave, valor, explicacao) values
  ('agente_piloto_inicio', '', 'Quando o piloto (modo sugestão) começou; vazio = sem piloto em andamento.'),
  ('agente_piloto_dias', '7', 'Duração do piloto em dias.'),
  ('agente_limite_minimo', '0', 'Menor limite que o agente aprova sozinho no modo automático (a faixa vai daqui até agente_alcada).')
on conflict (chave) do nothing;
