-- BI Vendas (17/12/2026): oitavo sistema do portal. O acesso passa a ser dado na tela Usuários, como nos outros.
-- A entrega dos dados continua conferindo bi.acessos (função bi-dados); o gatilho abaixo mantém essa lista igual ao
-- perfil: liberar em Usuários inclui o e-mail, tirar o acesso ou desativar a conta desliga.
-- Se o schema bi for removido, o gatilho não faz nada e Usuários segue funcionando.

alter table public.perfis add column if not exists papel_bi papel_usuario;  -- null = sem acesso ao BI Vendas

-- Quem já estava na lista e tem conta continua com acesso.
do $$
begin
  if to_regclass('bi.acessos') is not null then
    update public.perfis p set papel_bi = 'leitor'
      from auth.users u, bi.acessos a
     where u.id = p.id and lower(a.email) = lower(u.email) and a.ativo and p.ativo and p.papel_bi is null;
  end if;
end $$;

create or replace function public.bi_sincronizar_acesso() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_email text;
begin
  if to_regclass('bi.acessos') is null then return new; end if;
  select lower(email) into v_email from auth.users where id = new.id;
  if v_email is null then return new; end if;
  if new.ativo and new.papel_bi is not null then
    insert into bi.acessos (email, nome, ativo) values (v_email, new.nome, true)
      on conflict (email) do update set ativo = true, nome = excluded.nome;
  else
    update bi.acessos set ativo = false where lower(email) = v_email and ativo;
  end if;
  return new;
end $$;
revoke all on function public.bi_sincronizar_acesso() from public, anon, authenticated;

drop trigger if exists bi_sincronizar_acesso on public.perfis;
create trigger bi_sincronizar_acesso after insert or update of ativo, papel_bi, nome on public.perfis
  for each row execute function public.bi_sincronizar_acesso();
