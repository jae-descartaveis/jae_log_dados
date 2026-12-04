-- Devoluções (04/12/2026): só operador e administrador do Agendamento acessam (leitor não vê nem a lista).
drop policy if exists leitura on ag_devolucoes;
drop policy if exists leitura on ag_devolucoes_itens;
create policy leitura on ag_devolucoes for select using (papel_agendamento_atual() in ('operador', 'admin'));
create policy leitura on ag_devolucoes_itens for select using (papel_agendamento_atual() in ('operador', 'admin'));
