-- Módulo Compras (04/12/2026): terceiro sistema do portal, ao lado de Monitoramento e Agendamento.
-- Mesmo modelo do Agendamento (migração 0018): papel por sistema em perfis, null = sem acesso.
-- Ninguém ganha acesso automaticamente além de quem já administra usuários; o resto é liberado na tela Usuários.

alter table perfis add column if not exists papel_compras papel_usuario;  -- null = sem acesso ao Compras

update perfis set papel_compras = 'admin' where administrador and papel_compras is null;

-- Papel no Compras, para o RLS das tabelas que o módulo vai criar (prefixo cp_).
create or replace function papel_compras_atual() returns papel_usuario
language sql stable security definer set search_path = public as $$
  select papel_compras from perfis where id = auth.uid() and ativo
$$;
