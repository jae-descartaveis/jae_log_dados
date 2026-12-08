-- Agendamento (08/12/2026): a aba Parâmetros passa a ser do operador também (antes só do administrador). Janela de
-- recebimento (ag_parametros) e conferentes (ag_conferentes) gravam com papel operador ou admin; ag_cadastros já gravava.
drop policy if exists escrita on ag_parametros;
create policy escrita on ag_parametros for update
  using (papel_agendamento_atual() in ('admin', 'operador'))
  with check (papel_agendamento_atual() in ('admin', 'operador'));

drop policy if exists escrita on ag_conferentes;
create policy escrita on ag_conferentes for all
  using (papel_agendamento_atual() in ('admin', 'operador'))
  with check (papel_agendamento_atual() in ('admin', 'operador'));
