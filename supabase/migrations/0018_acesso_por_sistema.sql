-- Acesso por sistema (pedido de 25/11/2026): depois do login o usuário escolhe entre Monitoramento
-- (o sistema de indicadores que já existe) e Agendamento (sistema novo). A aba Usuários fica fora
-- dos dois sistemas e o administrador define, por usuário, a quais sistemas ele tem acesso e com
-- qual papel em cada um.
--
-- perfis.papel continua sendo o papel no Monitoramento: todo o RLS das tabelas de dados já depende
-- dele (papel_atual()), e a versão publicada na Vercel continua funcionando sem mudança.

alter table perfis
  add column administrador        boolean not null default false,  -- gerencia usuários (fora dos sistemas)
  add column acesso_monitoramento boolean not null default true,
  add column papel_agendamento    papel_usuario;                   -- null = sem acesso ao Agendamento

-- Quem já era admin continua gerenciando usuários e entra também no Agendamento como admin.
-- Operadores e leitores já criados ficam só no Monitoramento (papel_agendamento = null).
update perfis set administrador = true, papel_agendamento = 'admin' where papel = 'admin';

-- Sem acesso ao Monitoramento, o RLS não libera nenhum dado dele.
create or replace function papel_atual() returns papel_usuario
language sql stable security definer set search_path = public as $$
  select papel from perfis where id = auth.uid() and ativo and acesso_monitoramento
$$;

-- Papel no Agendamento, para o RLS das tabelas que o sistema novo vai criar.
create or replace function papel_agendamento_atual() returns papel_usuario
language sql stable security definer set search_path = public as $$
  select papel_agendamento from perfis where id = auth.uid() and ativo
$$;
