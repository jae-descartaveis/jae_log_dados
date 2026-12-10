-- Módulo Fiscal (10/12/2026): quinto sistema do portal. Junta as tarefas do fiscal que ficavam no Agendamento:
-- Devoluções (avaliar e liberar) e o Relatório de movimentação (marcar, gerar e assinar). As tabelas continuam as do
-- Agendamento (ag_); aqui entram o papel no Fiscal, a leitura dessas tabelas por quem tem o Fiscal e o sino separado
-- por sistema.

alter table perfis add column if not exists papel_fiscal papel_usuario;  -- null = sem acesso ao Fiscal
-- Quem já fazia o papel de fiscal continua fazendo: quem administra usuários vira administrador e o
-- "Operador + Fiscal" do Agendamento vira operador do Fiscal. O resto é liberado na tela Usuários.
update perfis set papel_fiscal = 'admin' where administrador and papel_fiscal is null;
update perfis set papel_fiscal = 'operador' where papel_fiscal is null and papel_agendamento = 'operador' and fiscal_agendamento;

create or replace function papel_fiscal_atual() returns papel_usuario
language sql stable security definer set search_path = public as $$
  select papel_fiscal from perfis where id = auth.uid() and ativo
$$;

-- Leitura pelo Fiscal (as regras do Agendamento continuam valendo; as políticas somam).
drop policy if exists leitura_fiscal on ag_devolucoes;
drop policy if exists leitura_fiscal on ag_devolucoes_itens;
drop policy if exists leitura_fiscal on ag_nfe;
drop policy if exists leitura_fiscal on ag_nfe_itens;
drop policy if exists leitura_fiscal on ag_agendamentos;
drop policy if exists leitura_fiscal on ag_notas;
drop policy if exists leitura_fiscal on ag_relatorios_movimentacao;
create policy leitura_fiscal on ag_devolucoes for select using (papel_fiscal_atual() is not null);
create policy leitura_fiscal on ag_devolucoes_itens for select using (papel_fiscal_atual() is not null);
create policy leitura_fiscal on ag_nfe for select using (papel_fiscal_atual() is not null);
create policy leitura_fiscal on ag_nfe_itens for select using (papel_fiscal_atual() is not null);
create policy leitura_fiscal on ag_agendamentos for select using (papel_fiscal_atual() is not null);
create policy leitura_fiscal on ag_notas for select using (papel_fiscal_atual() is not null);
create policy leitura_fiscal on ag_relatorios_movimentacao for select using (papel_fiscal_atual() is not null);

-- Sino por sistema: o Agendamento é avisado quando uma devolução é liberada; o Fiscal, quando chega uma nova.
alter table ag_notificacoes add column if not exists sistema text not null default 'agendamento' check (sistema in ('agendamento', 'fiscal'));
drop index if exists ag_notificacoes_usuario;
create index if not exists ag_notificacoes_usuario on ag_notificacoes (usuario_id, sistema, criado_em desc);
